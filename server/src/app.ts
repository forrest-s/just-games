import { createServer, type Server } from 'node:http';
import express, { type NextFunction, type Request, type Response } from 'express';
import { rateLimit } from 'express-rate-limit';
import type { Pool } from 'pg';
import { z } from 'zod';
import { authRoutes, playerOf, requirePlayer } from './auth.ts';
import type { Config } from './config.ts';
import { describe, handleErrors, HttpError } from './errors.ts';
import { addressKey, createTally, LIMITS } from './limits.ts';
import { createOnline } from './online.ts';
import { recordRoutes } from './records.ts';
import { saveRoutes } from './saves.ts';

// 2 to 20 letters and numbers, with single spaces, dots, dashes or underscores between them.
// No @, so it can't be an email address.
const newName = z.object({
    name: z.string().max(100).transform(name => name.normalize('NFKC').trim().replace(/\s+/g, ' '))
        .pipe(z.string().min(2).max(20).regex(/^[\p{L}\p{N}][\p{L}\p{M}\p{N}]*([ ._-][\p{L}\p{N}][\p{L}\p{M}\p{N}]*)*$/u))
});

const addressOf = (request: Request) => addressKey(request.ip);

export function createApp(config: Config, pool: Pool, limits = LIMITS): Server {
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

    // Guests can play online too.
    const online = createOnline(config, pool, limits, wrongTokens);
    app.use('/online', online.router);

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
        // 401 is a wrong token, and 410 a link to a game that isn't there.
        if ([401, 410].includes(describe(error).status)) wrongTokens.add(addressOf(request), 1);
        next(error);
    });
    app.use(handleErrors);

    const server = createServer(app);
    online.listen(server);
    // Open games would keep the server from closing.
    const close = server.close.bind(server);
    server.close = callback => {
        online.stop();
        return close(callback);
    };
    return server;
}
