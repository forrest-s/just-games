// Games in progress and settings. The API doesn't look inside them.
import { Router } from 'express';
import type { Pool } from 'pg';
import { z } from 'zod';
import { playerOf } from './auth.ts';
import { HttpError } from './errors.ts';

// Limits for each account, well above what the site uses. They only stop misuse.
const MOST_SAVES = 40; // the site has about 20
const LARGEST_SAVE = 100_000; // letters. Even 3,000 moves of Spider take about 25,000
const MOST_DATA = 500_000; // in all of an account's saves together

const key = z.string().regex(/^[a-z0-9-]{1,40}$/);

const save = z.object({
    data: z.base64().min(1).max(LARGEST_SAVE), // compressed by the browser
    revision: z.number().int().min(0).max(2_000_000_000), // the one this device last saw, or 0 for none
    changeId: z.uuid(),
    playedAt: z.iso.datetime()
});

export function saveRoutes(pool: Pool): Router {
    const router = Router();

    // The saves that have changed since the revisions the device knows: ?known=freecell:3,spider:1
    router.get('/saves', async (request, response) => {
        const text = z.string().max(5000).default('').parse(request.query.known);
        const known = Object.fromEntries(text.split(',').filter(Boolean).map(part => {
            const [name, revision] = part.split(':');
            return [key.parse(name), z.coerce.number().int().parse(revision)];
        }));
        const { rows } = await pool.query(`
            select key, data, revision, change_id as "changeId", played_at as "playedAt"
            from saves
            where player_id = $1 and revision is distinct from ($2::jsonb ->> key)::integer
            order by key`, [playerOf(response).id, JSON.stringify(known)]);
        response.json(rows);
    });

    // Changes a save, but only if nobody else has since the device last looked. Otherwise the
    // answer is 409, and the device fetches the newer one and decides which to keep.
    router.put('/saves/:key', async (request, response) => {
        const name = key.parse(request.params.key);
        const { data, revision, changeId, playedAt } = save.parse(request.body);
        const { id } = playerOf(response);

        const { rows } = await pool.query(`
            insert into saves (player_id, key, data, change_id, played_at)
            select $1, $2, $3, $5, least($6::timestamptz, now())
            where (
                select count(*) < $7 and coalesce(sum(length(data)), 0) + length($3) <= $8
                from saves where player_id = $1 and key <> $2
            )
            on conflict (player_id, key) do update set
                data = excluded.data,
                change_id = excluded.change_id,
                played_at = excluded.played_at,
                revision = saves.revision + 1
            where saves.revision = $4
            returning revision`,
            [id, name, data, revision, changeId, playedAt, MOST_SAVES, MOST_DATA]);
        if (rows[0]) return response.json({ revision: rows[0].revision });

        const existing = await pool.query('select revision, change_id from saves where player_id = $1 and key = $2', [id, name]);
        const latest = existing.rows[0];
        // The same change sent again, because the first answer never arrived.
        if (latest?.change_id === changeId) return response.json({ revision: latest.revision });
        // Turned down although it was up to date, so it must be one of the limits.
        if (!latest || latest.revision === revision) throw new HttpError(413, 'This account is full');
        throw new HttpError(409, 'Saved on another device since');
    });

    return router;
}
