import assert from 'node:assert/strict';
import { mkdtemp, readdir, rm, utimes, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, describe, test } from 'node:test';
import {
    checkBackup, countRows, isBackupRecent, listBackups, restoreBackup, saveBackup, type Tool
} from '../src/backup.ts';
import { startApi } from './helpers.ts';

// The tools in the database's own container, so they needn't be installed here.
const inContainer: Tool = (name, _version, settings) => {
    const inside = settings.PGHOST ? { ...settings, PGHOST: 'localhost', PGPORT: '5432' } : settings;
    return ['docker', 'compose', 'exec', '-T', ...Object.entries(inside).flatMap(([key, value]) => ['-e', `${key}=${value}`]),
        'database', name];
};

describe('backups', () => {
    let api: Awaited<ReturnType<typeof startApi>>;
    let url: string;
    let folder: string;

    before(async () => {
        folder = await mkdtemp(path.join(tmpdir(), 'just-games-'));
        api = await startApi({}, { backups: folder });
        url = api.databaseUrl;
        const ann = await api.signIn('ann@example.test');
        await ann.send('PATCH', '/me', { name: 'Ann' });
        await ann.send('PUT', '/saves/freecell', {
            data: 'YWJj', revision: 0, changeId: crypto.randomUUID(), playedAt: new Date().toISOString()
        });
    });
    after(async () => {
        await api.stop();
        await rm(folder, { recursive: true });
    });

    const health = async () => (await fetch(`${api.url}/health/backups`)).status;

    test('a backup restores with everything in it, and the live database is left alone', async () => {
        assert.equal(await health(), 503);
        const file = await saveBackup(url, folder, inContainer);
        assert.equal(await health(), 200);
        const { live, restored } = await checkBackup(url, file, inContainer);
        assert.deepEqual(restored, live);
        assert.deepEqual([live.players, live.saves], [1, 1]);

        // Changes since then are only in the live one.
        await api.pool.query("update players set name = 'Changed'");
        const name = `test_restored_${Date.now()}`;
        const restoredUrl = await restoreBackup(url, file, name, inContainer);
        try {
            const { default: pg } = await import('pg');
            const client = new pg.Client({ connectionString: restoredUrl });
            await client.connect();
            assert.equal((await client.query('select name from players')).rows[0].name, 'Ann');
            // The functions and rules came back too.
            await assert.rejects(client.query('insert into saves select * from saves'), /duplicate key/);
            await client.end();
            assert.deepEqual(await countRows(restoredUrl), await countRows(url));
            await assert.rejects(restoreBackup(url, file, name, inContainer), /already exists/);
        } finally {
            await api.pool.query(`drop database ${name}`);
        }
        const left = await api.pool.query("select datname from pg_database where datname like 'restore_check_%'");
        assert.equal(left.rows.length, 0);
    });

    test('old backups go, but only once there is a new one', async () => {
        for (const file of await listBackups(folder)) await rm(file);
        const old = path.join(folder, 'just-games-2020-01-01T00-00-00Z.dump');
        const other = path.join(folder, 'notes.txt');
        for (const file of [old, other]) await writeFile(file, 'x');
        await utimes(old, new Date(2020, 0, 1), new Date(2020, 0, 1));
        assert.equal(await isBackupRecent(folder), false);

        const broken: Tool = () => [process.execPath, '-e', 'console.error("no disk"); process.exit(1)', '--'];
        await assert.rejects(saveBackup(url, folder, broken), /no disk/);
        assert.deepEqual((await readdir(folder)).sort(), [path.basename(old), 'notes.txt']);

        const file = await saveBackup(url, folder, inContainer);
        assert.deepEqual((await readdir(folder)).sort(), [path.basename(file), 'notes.txt'].sort());
    });

    test('a damaged backup is noticed, and leaves no database behind', async () => {
        const file = path.join(folder, 'damaged.dump');
        await writeFile(file, 'PGDMP nonsense');
        await assert.rejects(checkBackup(url, file, inContainer), /failed/);
        const left = await api.pool.query("select datname from pg_database where datname like 'restore_check_%'");
        assert.equal(left.rows.length, 0);
    });

    test('a backup is late after a day and a half', async () => {
        await saveBackup(url, folder, inContainer);
        const hours = (count: number) => Date.now() + count * 60 * 60 * 1000;
        assert.deepEqual([await isBackupRecent(folder, hours(30)), await isBackupRecent(folder, hours(37))], [true, false]);
        assert.equal(await isBackupRecent(undefined), false);
    });
});
