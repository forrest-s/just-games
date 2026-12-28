import { readdir, readFile } from 'node:fs/promises';
import pg from 'pg';

const migrations = new URL('../migrations/', import.meta.url);

export function connect(url: string): pg.Pool {
    const pool = new pg.Pool({ connectionString: url, max: 5, connectionTimeoutMillis: 15_000 });
    // Neon closes connections nobody is using. Without this, that would stop the API.
    pool.on('error', error => console.error('Lost a database connection:', error.message));
    return pool;
}

// Runs any files in migrations/ that this database hasn't had yet, in order. Either all of
// them work or none do, and two copies of the API starting at once take turns.
export async function migrate(pool: pg.Pool): Promise<void> {
    const client = await pool.connect();
    try {
        await client.query('begin');
        await client.query("select pg_advisory_xact_lock(hashtext('just-games migrations'))");
        await client.query(`create table if not exists migrations (
            name text primary key, run_at timestamptz not null default now())`);
        const { rows } = await client.query<{ name: string }>('select name from migrations');
        const done = new Set(rows.map(row => row.name));
        const files = (await readdir(migrations)).filter(name => name.endsWith('.sql')).sort();
        for (const name of files.filter(file => !done.has(file))) {
            await client.query(await readFile(new URL(name, migrations), 'utf8'));
            await client.query('insert into migrations (name) values ($1)', [name]);
        }
        await client.query('commit');
    } catch (error) {
        await client.query('rollback');
        throw error;
    } finally {
        client.release();
    }
}
