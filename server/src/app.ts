import express, { type Express } from 'express';
import { rateLimit } from 'express-rate-limit';
import type { Pool } from 'pg';
import { authRoutes, playerOf, requirePlayer } from './auth.ts';
import type { Config } from './config.ts';
import { handleErrors, HttpError } from './errors.ts';
import { recordRoutes } from './records.ts';
import { saveRoutes } from './saves.ts';

export function createApp(config: Config, pool: Pool, requestsPerMinute = 200): Express {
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
            'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE',
            'Access-Control-Max-Age': '7200'
        });
        response.sendStatus(204);
    });

    app.use(rateLimit({ windowMs: 60_000, limit: requestsPerMinute, message: { error: 'Too many requests' } }));

    app.use('/auth', express.json({ limit: '10kb' }), authRoutes(config, pool));

    // Everything below needs a signed-in player. Checked before reading the body, which can be big.
    app.use(requirePlayer(pool), express.json({ limit: '1mb' }));

    app.get('/me', (_request, response) => { response.json(playerOf(response)); });

    // Deletes the account. Every other table goes with it, through "on delete cascade".
    app.delete('/me', async (_request, response) => {
        await pool.query('delete from players where id = $1', [playerOf(response).id]);
        response.sendStatus(204);
    });

    app.use(recordRoutes(pool), saveRoutes(pool));

    app.use(() => { throw new HttpError(404, 'Not found'); });
    app.use(handleErrors);
    return app;
}
