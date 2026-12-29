// Starts the real API on a new, empty database, with a stand-in for Google.
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import type { AddressInfo } from 'node:net';
import { startGoogle } from '../local/google.ts';
import { createApp } from '../src/app.ts';
import { connect, migrate } from '../src/database.ts';

const databaseUrl = process.env.TEST_DATABASE_URL ?? 'postgresql://just_games:local-only@localhost:5433/just_games';
export const site = 'http://site.test/just-games/';

// What the browser sends as a save. The API doesn't look inside, so it needn't be compressed.
export const pack = (value: unknown) => Buffer.from(JSON.stringify(value)).toString('base64');
export const unpack = (data: string) => JSON.parse(Buffer.from(data, 'base64').toString());

export type Answer = { status: number; body: any; headers: Headers };
export type Send = (method: string, path: string, body?: unknown) => Promise<Answer>;

const NO_LIMITS = {
    requestsPerMinute: 100_000, wrongTokens: 100_000, dailyBytes: Infinity, gamesPerHour: Infinity,
    connections: Infinity, connectionsPerMinute: Infinity, allConnections: Infinity
};

export async function startApi(limits: Partial<typeof NO_LIMITS> = {}, { backups }: { backups?: string } = {}) {
    const name = `test_${randomUUID().replaceAll('-', '')}`;
    const admin = connect(databaseUrl);
    await admin.query(`create database ${name}`);
    const url = new URL(databaseUrl);
    url.pathname = name;
    const pool = connect(url.href);
    await migrate(pool);

    const google = await startGoogle();
    const config = {
        DATABASE_URL: url.href, SITE_URL: site, API_URL: '', GOOGLE_CLIENT_ID: 'test', GOOGLE_CLIENT_SECRET: 'test',
        GOOGLE_ISSUER: google.url, HOST: '127.0.0.1', PORT: 0, BACKUPS_DIR: backups
    };
    // The API needs to know its own address, so find a free port first.
    const probe = (await import('node:http')).createServer().listen(0, '127.0.0.1');
    await new Promise(resolve => probe.once('listening', resolve));
    const { port } = probe.address() as AddressInfo;
    await new Promise(resolve => probe.close(resolve));
    config.API_URL = `http://127.0.0.1:${port}`;
    const start = () => createApp(config, pool, { ...NO_LIMITS, ...limits }).listen(port, '127.0.0.1');
    let server = start();
    await new Promise(resolve => server.once('listening', resolve));

    // As when the API is updated.
    async function restart() {
        const closed = new Promise(resolve => server.close(resolve));
        server.closeAllConnections();
        await closed;
        server = start();
        await new Promise(resolve => server.once('listening', resolve));
    }

    async function stop() {
        server.closeAllConnections();
        google.server.closeAllConnections();
        server.close();
        google.server.close();
        await pool.end();
        await admin.query(`drop database ${name} with (force)`);
        await admin.end();
    }

    const sendAs = (token?: string): Send => async (method, path, body) => {
        const response = await fetch(config.API_URL + path, {
            method,
            headers: { 'Content-Type': 'application/json', ...(token && { Authorization: `Bearer ${token}` }) },
            ...(body !== undefined && { body: JSON.stringify(body) })
        });
        const text = await response.text();
        return { status: response.status, body: text.startsWith('{') || text.startsWith('[') ? JSON.parse(text) : text, headers: response.headers };
    };

    // Goes to Google and back like a browser does. Returns the address the site is opened at.
    async function visitGoogle(email: string, { challenge = '', cancel = false, cookie = '' } = {}) {
        const start = await fetch(`${config.API_URL}/auth/google?challenge=${challenge}`, { redirect: 'manual' });
        const page = new URL(start.headers.get('location') ?? '');
        page.pathname = '/finish';
        page.searchParams.set('email', email);
        if (cancel) page.searchParams.set('cancel', '1');
        const finish = await fetch(page, { redirect: 'manual' });
        const callback = finish.headers.get('location') ?? '';
        const ownCookie = start.headers.get('set-cookie')?.split(';')[0] ?? '';
        const end = await fetch(callback, { redirect: 'manual', headers: { Cookie: cookie || ownCookie } });
        return { returned: new URL(end.headers.get('location') ?? ''), start, callback, cookie: ownCookie };
    }

    const makeSecret = () => {
        const secret = randomBytes(32).toString('base64url');
        return { secret, challenge: createHash('sha256').update(secret).digest('base64url') };
    };

    async function signIn(email: string) {
        const { secret, challenge } = makeSecret();
        const { returned } = await visitGoogle(email, { challenge });
        const { body } = await sendAs()('POST', '/auth/session', { code: returned.searchParams.get('code'), secret });
        return { ...body, send: sendAs(body.token) } as { token: string; player: { id: string; email: string; name: string | null; isListed: boolean }; send: Send };
    }

    return { pool, databaseUrl: url.href, url: config.API_URL, sendAs, visitGoogle, makeSecret, signIn, restart, stop };
}
