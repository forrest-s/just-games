// Backs up the database, and puts backups back. Run as:
//   node src/backup.ts save      saves a backup, then deletes the old ones
//   node src/backup.ts check     restores the newest into a temporary database and compares it
//   node src/backup.ts restore   restores the newest into a new database, and leaves it there
//   node src/backup.ts restore <file>
// Nothing here ever writes to the live database.
import { spawn } from 'node:child_process';
import { createReadStream, createWriteStream, existsSync } from 'node:fs';
import { mkdir, readdir, rename, rm, stat } from 'node:fs/promises';
import path from 'node:path';
import { pipeline } from 'node:stream/promises';
import pg from 'pg';

const KEEP_DAYS = 14;
const LATE_HOURS = 36; // backups are daily, so by now one has been missed
const NAME = /^just-games-[\dTZ-]+\.dump$/;
const DAY = 24 * 60 * 60 * 1000;

// The command that runs one of PostgreSQL's own tools. Tests replace this.
export type Tool = (name: 'pg_dump' | 'pg_restore', version: number, settings: Record<string, string>) => string[];

// Ubuntu keeps each version in its own folder. pg_dump can't be older than the database.
const installed: Tool = (name, version) => {
    const file = `/usr/lib/postgresql/${version}/bin/${name}`;
    return [existsSync(file) ? file : name];
};

// Passed as environment variables, because other users can see a command's arguments.
function settingsFrom(databaseUrl: string): Record<string, string> {
    const url = new URL(databaseUrl);
    const settings: Record<string, string> = {
        PGHOST: url.hostname, PGPORT: url.port || '5432', PGUSER: decodeURIComponent(url.username),
        PGPASSWORD: decodeURIComponent(url.password), PGDATABASE: decodeURIComponent(url.pathname.slice(1))
    };
    const options = { sslmode: 'PGSSLMODE', channel_binding: 'PGCHANNELBINDING' };
    for (const [name, variable] of Object.entries(options)) {
        const value = url.searchParams.get(name);
        if (value) settings[variable] = value;
    }
    return settings;
}

async function withDatabase<Result>(url: string, use: (client: pg.Client) => Promise<Result>): Promise<Result> {
    const client = new pg.Client({ connectionString: url, connectionTimeoutMillis: 15_000 });
    await client.connect();
    try {
        return await use(client);
    } finally {
        await client.end();
    }
}

const versionOf = (url: string) => withDatabase(url, async client =>
    Math.floor(Number((await client.query('show server_version_num')).rows[0].server_version_num) / 10_000));

// Runs a tool with a file as its input or output.
async function run(command: string[], settings: Record<string, string>, { from, to }: { from?: string; to?: string }) {
    const [file, ...options] = command;
    const child = spawn(file!, options, { env: { ...process.env, ...settings }, stdio: ['pipe', 'pipe', 'pipe'] });
    let problems = '';
    child.stderr.on('data', data => { problems += data; });
    const ended = new Promise<number | null>((resolve, reject) => {
        child.on('error', reject);
        child.on('close', resolve);
    });
    // If the tool stops early, its exit code says more than the broken pipe does.
    child.stdin.on('error', () => {});
    if (from) createReadStream(from).pipe(child.stdin);
    else child.stdin.end();
    const written = to ? pipeline(child.stdout, createWriteStream(to, { mode: 0o600 })) : child.stdout.resume() && null;
    const [code] = await Promise.all([ended, written]);
    if (code !== 0) throw new Error(`${file} failed: ${problems.trim()}`);
}

// Oldest first, as the names start with the time.
export async function listBackups(folder: string): Promise<string[]> {
    const names = await readdir(folder).catch(() => []);
    return names.filter(name => NAME.test(name)).sort().map(name => path.join(folder, name));
}

export async function isBackupRecent(folder: string | undefined, now = Date.now()): Promise<boolean> {
    const newest = folder && (await listBackups(folder)).at(-1);
    return Boolean(newest) && now - (await stat(newest as string)).mtimeMs < LATE_HOURS * DAY / 24;
}

export async function saveBackup(databaseUrl: string, folder: string, tool: Tool = installed): Promise<string> {
    await mkdir(folder, { recursive: true, mode: 0o700 });
    const file = path.join(folder, `just-games-${new Date().toISOString().replaceAll(':', '-').replace(/\.\d+/, '')}.dump`);
    const partial = `${file}.partial`;
    const settings = settingsFrom(databaseUrl);
    const version = await versionOf(databaseUrl);
    try {
        // Only the site's own tables, not anything the database's host has added.
        const options = ['--format=custom', '--schema=public', '--no-owner', '--no-privileges'];
        await run([...tool('pg_dump', version, settings), ...options], settings, { to: partial });
        // Reads all of it back, without a database.
        await run([...tool('pg_restore', version, {}), '--file=-'], {}, { from: partial });
        await rename(partial, file);
    } finally {
        await rm(partial, { force: true });
    }
    // Only once there is a new one.
    for (const old of await listBackups(folder)) {
        if (Date.now() - (await stat(old)).mtimeMs > KEEP_DAYS * DAY) await rm(old);
    }
    return file;
}

// Makes a new database beside the live one and restores into it. Returns its address.
export async function restoreBackup(databaseUrl: string, file: string, name: string, tool: Tool = installed): Promise<string> {
    if (!/^[a-z0-9_]+$/.test(name)) throw new Error('Not a database name');
    const url = new URL(databaseUrl);
    url.pathname = name;
    const version = await versionOf(databaseUrl);
    await withDatabase(databaseUrl, client => client.query(`create database ${name}`)); // fails if there is one already
    try {
        // The backup has its own copy of this.
        await withDatabase(url.href, client => client.query('drop schema if exists public'));
        const settings = settingsFrom(url.href);
        const options = [`--dbname=${name}`, '--no-owner', '--no-privileges', '--single-transaction', '--exit-on-error'];
        await run([...tool('pg_restore', version, settings), ...options], settings, { from: file });
    } catch (error) {
        await dropDatabase(databaseUrl, name);
        throw error;
    }
    return url.href;
}

const dropDatabase = (databaseUrl: string, name: string) =>
    withDatabase(databaseUrl, client => client.query(`drop database ${name}`));

// How many rows each table has.
export const countRows = (url: string) => withDatabase(url, async client => {
    const { rows } = await client.query<{ name: string }>(
        "select tablename as name from pg_tables where schemaname = 'public' order by 1");
    const counts: Record<string, number> = {};
    for (const { name } of rows) {
        counts[name] = Number((await client.query(`select count(*) from public.${pg.escapeIdentifier(name)}`)).rows[0].count);
    }
    return counts;
});

// Proves that a backup can be restored, then removes the database it made to do so.
export async function checkBackup(databaseUrl: string, file: string, tool: Tool = installed) {
    const name = `restore_check_${Date.now()}`;
    const restored = await restoreBackup(databaseUrl, file, name, tool);
    try {
        return { live: await countRows(databaseUrl), restored: await countRows(restored) };
    } finally {
        await dropDatabase(databaseUrl, name);
    }
}

async function main([command, chosen]: string[]) {
    const { DATABASE_URL: url, BACKUPS_DIR: folder } = process.env;
    if (!url || !folder) throw new Error('Set DATABASE_URL and BACKUPS_DIR');
    if (command === 'version') return console.log(await versionOf(url));
    if (command === 'save') {
        const file = await saveBackup(url, folder);
        return console.log(`Saved ${file} (${(await stat(file)).size} bytes)`);
    }
    const file = chosen ?? (await listBackups(folder)).at(-1);
    if (!file) throw new Error('There are no backups yet');
    console.log(`Using ${file}`);
    if (command === 'check') {
        const { live, restored } = await checkBackup(url, file);
        console.table(Object.fromEntries(Object.keys({ ...live, ...restored })
            .map(name => [name, { live: live[name], restored: restored[name] }])));
        const missing = Object.keys(live).filter(name => !(name in restored));
        if (missing.length > 0) throw new Error(`Not in the backup: ${missing.join(', ')}`);
        return console.log('The backup restores. Rows added or deleted since it was made can differ.');
    }
    if (command === 'restore') {
        const name = `just_games_restored_${new Date().toISOString().replace(/\D/g, '').slice(0, 14)}`;
        await restoreBackup(url, file, name);
        return console.log(`Restored into a new database called ${name}. The live one hasn't changed.\n`
            + 'To use it, change the database name at the end of DATABASE_URL.');
    }
    throw new Error('Use save, check or restore');
}

if (import.meta.main) {
    await main(process.argv.slice(2)).catch(error => {
        console.error(error.message);
        process.exitCode = 1;
    });
}
