// Finished games, and the totals worked out from them. The rules for combining games from
// several devices are database functions, in migrations/001_accounts.sql.
import { Router } from 'express';
import type { Pool } from 'pg';
import { z } from 'zod';
import { playerOf } from './auth.ts';

const name = z.string().min(1).max(40);
const count = z.number().int().min(0).max(1_000_000_000).default(0);
const numbers = z.record(name, z.number());

// Only the server adds these: online games, and the daily word.
const isAllowed = (level: string) => !['online', 'daily'].includes(level);

const results = z.array(z.object({
    id: z.uuid(),
    game: name,
    level: name.refine(isAllowed),
    won: z.boolean().nullable(),
    isCounted: z.boolean(),
    stats: numbers,
    finishedAt: z.iso.datetime()
})).max(500);

const guestRecords = z.object({
    id: z.uuid(),
    takenAt: z.iso.datetime(),
    records: z.record(name, z.record(name.refine(isAllowed), z.object({
        played: count,
        won: count,
        streak: count,
        longestStreak: count,
        guesses: count,
        unknownGuesses: count,
        best: numbers.default({})
    })))
});

// Calls onClear() when someone clears theirs, as the leaderboards have changed.
export function recordRoutes(pool: Pool, onClear: () => void): Router {
    const router = Router();

    router.get('/records', async (_request, response) => {
        const { rows } = await pool.query('select my_records($1) as records', [playerOf(response).id]);
        response.json(rows[0].records);
    });

    router.delete('/records', async (_request, response) => {
        await pool.query('select clear_records($1)', [playerOf(response).id]);
        onClear();
        response.sendStatus(204);
    });

    router.post('/results', async (request, response) => {
        const games = results.parse(request.body);
        await pool.query('select send_results($1, $2)', [playerOf(response).id, JSON.stringify(games)]);
        response.sendStatus(204);
    });

    // Records from before the player signed in.
    router.post('/record-imports', async (request, response) => {
        const { id, records, takenAt } = guestRecords.parse(request.body);
        await pool.query('select import_records($1, $2, $3, $4)',
            [playerOf(response).id, id, JSON.stringify(records), takenAt]);
        response.sendStatus(204);
    });

    return router;
}
