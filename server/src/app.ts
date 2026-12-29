import { createServer, type Server } from 'node:http';
import express, { type NextFunction, type Request, type Response } from 'express';
import { rateLimit } from 'express-rate-limit';
import type { Pool } from 'pg';
import { z } from 'zod';
import { authRoutes, PLAYER, playerOf, requirePlayer } from './auth.ts';
import { isBackupRecent } from './backup.ts';
import type { Config } from './config.ts';
import { dailyRoutes } from './daily.ts';
import { describe, handleErrors, HttpError } from './errors.ts';
import { createLeaderboards } from './leaderboards.ts';
import { addressKey, createTally, LIMITS } from './limits.ts';
import { isRude, newName } from './names.ts';
import { createOnline } from './online.ts';
import { recordRoutes } from './records.ts';
import { saveRoutes } from './saves.ts';

const accountChange = z.object({ name: newName.optional(), isListed: z.boolean().optional() })
    .refine(({ name, isListed }) => name !== undefined || isListed !== undefined);

const addressOf = (request: Request) => addressKey(request.ip);

export function createApp(config: Config, pool: Pool, limits = LIMITS): Server {
    const app = express();
    const siteOrigin = new URL(config.SITE_URL).origin;
    app.disable('x-powered-by');
    app.set('trust proxy', 1); // Caddy sits in front, and passes on the real address

    // Doesn't touch the database, so checking on the API doesn't wake it up.
    app.get('/health', (_request, response) => { response.json({ ok: true }); });
    app.get('/health/backups', async (_request, response) => {
        const ok = await isBackupRecent(config.BACKUPS_DIR);
        response.status(ok ? 200 : 503).json({ ok });
    });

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

    // Guests can look at the leaderboards and play online too.
    const leaderboards = createLeaderboards(pool);
    app.get('/leaderboards', leaderboards.show);
    const online = createOnline(config, pool, limits, wrongTokens, leaderboards.forget);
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

    // Changes the player's name, or whether they are on the leaderboards. Answers with the
    // account as it is now.
    app.patch('/me', async (request, response) => {
        const player = playerOf(response);
        const { name, isListed } = accountChange.parse(request.body);
        const nameAfter = name ?? player.name;
        if (isListed && nameAfter === null) throw new HttpError(400, 'Choose a player name first');
        // Also checked when asking to be listed, as the name may be older than the filter.
        if (nameAfter !== null && (name !== undefined || isListed) && isRude(nameAfter)) {
            throw new HttpError(422, 'Please choose a different name');
        }
        const { rows } = await pool.query(`
            update players set name = coalesce($2, name), is_listed = coalesce($3, is_listed)
            where id = $1 returning ${PLAYER}`, [player.id, name ?? null, isListed ?? null]);
        if (!rows[0]) throw new HttpError(401, 'Not signed in');
        leaderboards.forget();
        response.json(rows[0]);
    });

    // Deletes the account. Every other table goes with it, through "on delete cascade".
    app.delete('/me', async (_request, response) => {
        await pool.query('delete from players where id = $1', [playerOf(response).id]);
        leaderboards.forget();
        response.sendStatus(204);
    });

    app.use(recordRoutes(pool, leaderboards.forget), dailyRoutes(pool, leaderboards.forget), saveRoutes(pool));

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
