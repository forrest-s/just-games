// The daily word: the same one for everyone, changing at midnight UTC. The browser only gets
// the marks for each guess, and is told the word once its game is over.
import { randomUUID } from 'node:crypto';
import { Router } from 'express';
import type { Pool } from 'pg';
import { z } from 'zod';
import { playerOf } from './auth.ts';
import { HttpError } from './errors.ts';
import { GUESSES, LENGTH, markGuess, words } from './five-letters.ts';

const NO_REPEATS = 200; // days before a word can come up again

const TODAY = "(now() at time zone 'UTC')::date";
export const SECONDS_LEFT = `ceil(extract(epoch from (${TODAY} + 1) - (now() at time zone 'UTC')))::integer`;

type Today = { day: string; word: string; secondsLeft: number };
type Game = { guesses: string[]; won: boolean | null };

async function findToday(pool: Pool): Promise<Today> {
    const find = async () => (await pool.query(`
        select day::text, word, ${SECONDS_LEFT} as "secondsLeft" from daily_words where day = ${TODAY}`)).rows[0];
    const found = await find();
    if (found) return found;
    // If two people are first at the same moment, one word is kept and both get it.
    await pool.query(`
        insert into daily_words (day, word)
        select ${TODAY}, word from unnest($1::text[]) as word
        where word not in (select word from daily_words where day > ${TODAY} - $2::integer)
        order by gen_random_uuid() limit 1
        on conflict do nothing`, [words, NO_REPEATS]);
    return find();
}

const answerWith = ({ day, word, secondsLeft }: Today, { guesses, won }: Game) => ({
    day,
    secondsLeft,
    guesses: guesses.map(guess => ({ word: guess, marks: markGuess(guess, word) })),
    won,
    answer: won === null ? null : word
});

// `day` and `number` say what the browser was looking at, so that a guess sent again, or from
// a second device, never uses up another try.
const newGuess = z.object({
    day: z.iso.date(),
    number: z.number().int().min(0).max(GUESSES - 1),
    guess: z.string().length(LENGTH).regex(/^[a-z]+$/)
});

// Calls onFinish() when someone finishes, as the leaderboards have changed.
export function dailyRoutes(pool: Pool, onFinish: () => void): Router {
    const router = Router();

    router.get('/daily', async (_request, response) => {
        const today = await findToday(pool);
        const { rows } = await pool.query<Game>(
            'select guesses, won from daily_games where player_id = $1 and day = $2', [playerOf(response).id, today.day]);
        response.json(answerWith(today, rows[0] ?? { guesses: [], won: null }));
    });

    router.post('/daily/guesses', async (request, response) => {
        const { day, number, guess } = newGuess.parse(request.body);
        const player = playerOf(response).id;
        const today = await findToday(pool);
        if (day !== today.day) throw new HttpError(409, 'There is a new word');

        const client = await pool.connect();
        try {
            await client.query('begin');
            await client.query(
                'insert into daily_games (player_id, day) values ($1, $2) on conflict do nothing', [player, day]);
            const { rows } = await client.query<Game>(
                'select guesses, won from daily_games where player_id = $1 and day = $2 for update', [player, day]);
            let game = rows[0]!;
            if (game.won === null && number === game.guesses.length) {
                const guesses = [...game.guesses, guess];
                const won = guess === today.word ? true : guesses.length === GUESSES ? false : null;
                game = { guesses, won };
                await client.query(`
                    update daily_games set guesses = $3, won = $4, finished_at = case when $4::boolean is null then null else now() end
                    where player_id = $1 and day = $2`, [player, day, guesses, won]);
                if (won !== null) {
                    await client.query(`
                        insert into results (player_id, id, game, level, won, is_counted, stats, finished_at)
                        values ($1, $2, 'five-letters', 'daily', $3, true, $4, now())`,
                        [player, randomUUID(), won, won ? { guesses: guesses.length } : {}]);
                }
            }
            await client.query('commit');
            if (game.won !== null) onFinish();
            response.json(answerWith(today, game));
        } catch (error) {
            await client.query('rollback').catch(() => {}); // the connection itself may be what failed
            throw error;
        } finally {
            client.release();
        }
    });

    return router;
}
