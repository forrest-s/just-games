// The leaderboards. Anyone can look at them, but only players who asked to be are on them.
import type { Request, Response } from 'express';
import type { Pool } from 'pg';
import { findPlayer } from './auth.ts';
import { boardGames } from './boards.ts';
import { SECONDS_LEFT } from './daily.ts';

const KEPT_FOR = 60_000; // ms to use the same copy, so that a busy page doesn't keep the database awake
const SHOWN = 20;
const MOST_FROM_ONE = 3; // wins a month that count against the same person, so friends can't trade them

type Row = { id: string; place: number; name: string } & Record<string, unknown>;

// Results from before a player cleared their records don't count.
const LISTED = `
    listed as (
        select id, name, coalesce(records_cleared_at, '-infinity') as cleared_at
        from players where is_listed and not is_blocked and name is not null
    )`;
const TODAY = "(now() at time zone 'UTC')::date";
const MONTH = "date_trunc('month', now() at time zone 'UTC')";

const ONLINE = `
    with ${LISTED},
    this_month as (
        select winner, loser, finished_at from online_results
        where game = $1 and finished_at >= ${MONTH} at time zone 'UTC'
    ),
    wins as (
        select id, sum(counted) as wins from (
            select listed.id, least(count(*), ${MOST_FROM_ONE}) as counted
            from this_month join listed on listed.id = winner and finished_at > cleared_at
            group by listed.id, loser
        ) as pairs group by id
    ),
    losses as (
        select id, sum(counted) as losses from (
            select listed.id, least(count(*), ${MOST_FROM_ONE}) as counted
            from this_month join listed on listed.id = loser and finished_at > cleared_at
            group by listed.id, winner
        ) as pairs group by id
    )
    select id, name, wins::integer, coalesce(losses, 0)::integer as losses,
        rank() over (order by wins desc, coalesce(losses, 0))::integer as place
    from wins join listed using (id) left join losses using (id)
    order by place, lower(name)`;

const DAILY_TODAY = `
    with ${LISTED}
    select id, name, cardinality(guesses) as guesses, rank() over (order by cardinality(guesses))::integer as place
    from daily_games join listed on id = player_id and finished_at > cleared_at
    where day = ${TODAY} and won
    order by place, lower(name)`;

// 6 points for getting it in one guess, down to 1 for six.
const DAILY_MONTH = `
    with ${LISTED}
    select id, name, sum(7 - cardinality(guesses))::integer as points, count(*)::integer as solved,
        rank() over (order by sum(7 - cardinality(guesses)) desc)::integer as place
    from daily_games join listed on id = player_id and finished_at > cleared_at
    where day >= ${MONTH}::date and won
    group by id, name
    order by place, lower(name)`;

export function createLeaderboards(pool: Pool) {
    let latest: { loadedAt: number; boards: ReturnType<typeof load> } | null = null;

    async function load() {
        const games = Object.keys(boardGames);
        const [today, month, date, ...online] = await Promise.all([
            pool.query<Row>(DAILY_TODAY), pool.query<Row>(DAILY_MONTH),
            pool.query(`select to_char(now() at time zone 'UTC', 'YYYY-MM') as month, ${SECONDS_LEFT} as left`),
            ...games.map(game => pool.query<Row>(ONLINE, [game]))
        ]);
        return { month: date.rows[0].month as string, lists: { today: today.rows, month: month.rows },
            games: games.map((game, i) => [game, online[i]!.rows] as const),
            endsAt: Date.now() + date.rows[0].left * 1000 };
    }

    async function read() {
        const copy = latest; // forget() can clear it at any moment
        if (copy && Date.now() - copy.loadedAt < KEPT_FOR) {
            const boards = await copy.boards;
            if (Date.now() < boards.endsAt) return boards;
        }
        const next = { loadedAt: Date.now(), boards: load() };
        latest = next;
        next.boards.catch(() => { if (latest === next) latest = null; }); // so the next try can work
        return next.boards;
    }

    return {
        // Call this when something changes that people should see straight away.
        forget() { latest = null; },

        async show(request: Request, response: Response) {
            const player = await findPlayer(pool, request);
            const { month, lists, games } = await read();
            const board = (rows: Row[]) => {
                // The IDs stay here. `isMine` marks the player's own row.
                const all = rows.map(({ id, ...row }) => ({ ...row, isMine: id === player?.id }));
                const mine = all.findIndex(row => row.isMine);
                return { top: all.slice(0, SHOWN), mine: mine >= SHOWN ? all[mine] : null };
            };
            response.json({ month, games: Object.fromEntries(games.map(([game, rows]) => [game, board(rows)])), today: board(lists.today), daily: board(lists.month) });
        }
    };
}
