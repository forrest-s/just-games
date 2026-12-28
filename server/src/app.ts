import express, { type Express, type NextFunction, type Request, type Response } from 'express';
import { ipKeyGenerator, rateLimit } from 'express-rate-limit';
import type { Pool } from 'pg';
import { z } from 'zod';
import { authRoutes, playerOf, requirePlayer } from './auth.ts';
import type { Config } from './config.ts';
import { describe, handleErrors, HttpError } from './errors.ts';
import { recordRoutes } from './records.ts';
import { saveRoutes } from './saves.ts';

// The first two are for each internet address. Wrong tokens are limited more tightly, since each
// one has to be looked up, which keeps the database awake. The last is what each account may send
// and fetch in a day, because both hosts only allow so much. An hour of playing takes about 1 MB.
const LIMITS = { requestsPerMinute: 200, wrongTokens: 30, dailyBytes: 20_000_000 };

// Adds up something for each address or account, starting again every `period` ms.
function createTally(period: number) {
    const totals = new Map<string, number>();
    let startedAt = Date.now();
    return {
        get(name: string): number {
            if (Date.now() - startedAt >= period) {
                totals.clear();
                startedAt = Date.now();
            }
            return totals.get(name) ?? 0;
        },
        add(name: string, amount: number) { totals.set(name, (totals.get(name) ?? 0) + amount); }
    };
}

// 2 to 20 letters and numbers, with single spaces, dots, dashes or underscores between them.
// No @, so it can't be an email address.
const newName = z.object({
    name: z.string().max(100).transform(name => name.normalize('NFKC').trim().replace(/\s+/g, ' '))
        .pipe(z.string().min(2).max(20).regex(/^[\p{L}\p{N}][\p{L}\p{M}\p{N}]*([ ._-][\p{L}\p{N}][\p{L}\p{M}\p{N}]*)*$/u))
});

const addressOf = (request: Request) => ipKeyGenerator(request.ip ?? '');

export function createApp(config: Config, pool: Pool, limits = LIMITS): Express {
    const app = express();
    const siteOrigin = new URL(config.SITE_URL).origin;
    app.disable('x-powered-by');
    app.set('trust proxy', 1); // Caddy sits in front, and passes on the real address

    // Doesn't touch the database, so checking on the API doesn't wake it up.
    app.get('/health', (_request, response) => { response.json({ ok: true }); });

    // Only the site itself may use the API from a browser.
    app.use((request, response, next) => {
        response.set({
            'Access-Control-Allow-Origin': siteOrigin,
            'Cache-Control': 'no-store',
            'Referrer-Policy': 'no-referrer',
            'X-Content-Type-Options': 'nosniff',
            Vary: 'Origin'
        });
        if (request.method !== 'OPTIONS') return next();
        response.set({
            'Access-Control-Allow-Headers': 'Authorization, Content-Type',
            'Access-Control-Allow-Methods': 'GET, POST, PUT, PATCH, DELETE',
            'Access-Control-Max-Age': '7200'
        });
        response.sendStatus(204);
    });

    const message = { error: 'Too many requests' };
    app.use(rateLimit({ windowMs: 60_000, limit: limits.requestsPerMinute, message }));
    const wrongTokens = createTally(15 * 60_000);
    app.use((request, response, next) => {
        if (wrongTokens.get(addressOf(request)) < limits.wrongTokens) next();
        else response.status(429).json(message);
    });

    app.use('/auth', express.json({ limit: '10kb' }), authRoutes(config, pool));

    // Everything below needs a signed-in player. Checked before reading the body, which can be big.
    const bytes = createTally(24 * 60 * 60_000);
    app.use(requirePlayer(pool), (_request, response, next) => {
        const { id } = playerOf(response);
        if (bytes.get(id) >= limits.dailyBytes) return void response.status(429).json(message);
        const { socket } = response;
        const before = socket?.bytesWritten ?? 0;
        response.once('close', () => bytes.add(id, (socket?.bytesWritten ?? 0) - before));
        next();
    }, express.json({
        limit: '300kb',
        verify: (_request, response, body) => bytes.add(playerOf(response as Response).id, body.length)
    }));

    app.get('/me', (_request, response) => { response.json(playerOf(response)); });

    // Changes the player's name, and answers with the account as it is now.
    app.patch('/me', async (request, response) => {
        const { name } = newName.parse(request.body);
        const { rows } = await pool.query(
            'update players set name = $2 where id = $1 returning id, email, name', [playerOf(response).id, name]);
        if (!rows[0]) throw new HttpError(401, 'Not signed in');
        response.json(rows[0]);
    });

    // Deletes the account. Every other table goes with it, through "on delete cascade".
    app.delete('/me', async (_request, response) => {
        await pool.query('delete from players where id = $1', [playerOf(response).id]);
        response.sendStatus(204);
    });

    app.use(recordRoutes(pool), saveRoutes(pool));

    app.use(() => { throw new HttpError(404, 'Not found'); });
    app.use((error: unknown, request: Request, _response: Response, next: NextFunction) => {
        if (describe(error).status === 401) wrongTokens.add(addressOf(request), 1);
        next(error);
    });
    app.use(handleErrors);
    return app;
}
