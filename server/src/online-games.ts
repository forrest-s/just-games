// Online games in the database. Every change is checked here, with the game locked, so two
// messages arriving at the same moment can't both get in.
import { randomUUID } from 'node:crypto';
import type { Pool, PoolClient } from 'pg';
import { hash, randomText } from './auth.ts';
import { HttpError } from './errors.ts';
import { type BoardGame, boardGames, type State } from './boards.ts';
import { otherSeat, type Seat, turnAfter } from './four-in-a-row.ts';

export type Game = State & {
    id: string;
    game: string; // one of boardGames
    players: [string | null, string | null]; // account IDs
    names: [string | null, string | null];
    hasJoined: boolean; // whether the second seat is taken
    round: number;
    roundId: string;
    winner: Seat | 0 | null;
    gaveUp: boolean; // whether that is how it ended
    rematchBy: Seat | null;
    version: number;
};

// `round` and `number` say what the browser was looking at, so that a message sent again, or
// one that arrives late, does nothing.
export type Action =
    | { type: 'move'; round: number; number: number; move: unknown }
    | { type: 'setup'; round: number; setup: unknown }
    | { type: 'give-up'; round: number }
    | { type: 'rematch'; round: number };

const KEPT_FOR = "interval '7 days'";
const gone = () => new HttpError(410, "That game isn't there any more");

const FIND = `
    select games.*, one.name as name_1, two.name as name_2
    from online_games as games
    left join players as one on one.id = player_1
    left join players as two on two.id = player_2
    where games.updated_at > now() - ${KEPT_FOR}`;

export const rulesOf = ({ game }: Game): BoardGame => boardGames[game]!;

const toGame = (row: any): Game => ({
    id: row.id,
    game: row.game,
    players: [row.player_1, row.player_2],
    names: [row.name_1, row.name_2],
    hasJoined: row.seat_2 !== null,
    round: row.round,
    roundId: row.round_id,
    firstSeat: row.first_seat,
    moves: row.moves,
    setups: [row.setup_1, row.setup_2],
    winner: row.winner,
    gaveUp: row.gave_up,
    rematchBy: row.rematch_by,
    version: row.version
});

// Makes a game, and returns the code for its link and the token for the first seat.
export async function createGame(pool: Pool, game: string, playerId: string | null) {
    const [code, token] = [randomText(), randomText()];
    await pool.query('insert into online_games (game, code_hash, seat_1, player_1) values ($1, $2, $3, $4)',
        [game, hash(code), hash(token), playerId]);
    return { code, token };
}

// What someone who opens an invite link sees before joining.
export async function findInvite(pool: Pool, code: string) {
    const { rows } = await pool.query(`${FIND} and code_hash = $1`, [hash(code)]);
    if (!rows[0]) throw gone();
    const { game, names, hasJoined } = toGame(rows[0]);
    return { game, host: names[0], isFull: hasJoined };
}

// Takes the second seat, and returns its token. If two people press Join at once, one gets it.
export async function joinGame(pool: Pool, code: string, playerId: string | null) {
    const token = randomText();
    const { rows } = await pool.query(`
        update online_games set seat_2 = $2, player_2 = $3, version = version + 1, updated_at = now()
        where code_hash = $1 and seat_2 is null and updated_at > now() - ${KEPT_FOR}
        returning id`, [hash(code), hash(token), playerId]);
    if (!rows[0]) {
        await findInvite(pool, code);
        throw new HttpError(409, 'This game already has two players');
    }
    return { token, id: rows[0].id as string };
}

export async function findSeat(client: Pool | PoolClient, token: string, { isLocked = false } = {}) {
    const { rows } = await client.query(
        `${FIND} and (seat_1 = $1 or seat_2 = $1) ${isLocked ? 'for update of games' : ''}`, [hash(token)]);
    if (!rows[0]) throw gone();
    return { game: toGame(rows[0]), seat: (rows[0].seat_1.equals(hash(token)) ? 1 : 2) as Seat };
}

export async function findGame(pool: Pool, id: string): Promise<Game> {
    const { rows } = await pool.query(`${FIND} and games.id = $1`, [id]);
    if (!rows[0]) throw gone();
    return toGame(rows[0]);
}

// What an action changes, or null if it's out of date and changes nothing.
function apply(game: Game, seat: Seat, action: Action): Partial<Game> | null {
    if (action.round !== game.round || !game.hasJoined) return null;

    if (action.type === 'rematch') {
        if (game.winner === null || game.rematchBy === seat) return null;
        if (game.rematchBy === null) return { rematchBy: seat };
        return {
            round: game.round + 1, roundId: randomUUID(), firstSeat: otherSeat(game.firstSeat),
            moves: [], setups: [null, null], winner: null, gaveUp: false, rematchBy: null
        };
    }
    if (game.winner !== null) return null;
    if (action.type === 'give-up') return { winner: otherSeat(seat), gaveUp: true };

    const rules = rulesOf(game);
    if (action.type === 'setup') {
        if (!rules.isSetup || game.setups[seat - 1] !== null) return null; // no changing it afterwards
        if (!rules.isSetup(action.setup)) throw new HttpError(400, "That isn't allowed");
        return { setups: seat === 1 ? [action.setup, game.setups[1]] : [game.setups[0], action.setup] };
    }
    if (rules.isSetup && game.setups.includes(null)) return null; // not started

    if (action.number !== game.moves.length) return null;
    if (turnAfter(game.moves.length, game.firstSeat) !== seat) throw new HttpError(409, "It isn't your turn");
    return { winner: rules.play(game, action.move), moves: [...game.moves, action.move] };
}

// Makes one player's move, or whatever else they asked for, and returns the game afterwards.
export async function act(pool: Pool, token: string, action: Action): Promise<Game> {
    const client = await pool.connect();
    try {
        await client.query('begin');
        const { game, seat } = await findSeat(client, token, { isLocked: true });
        const change = apply(game, seat, action);
        if (!change) {
            await client.query('rollback');
            return game;
        }
        const after = { ...game, ...change, version: game.version + 1 };
        await client.query(`
            update online_games set round = $2, round_id = $3, first_seat = $4, moves = $5, winner = $6,
                rematch_by = $7, version = $8, setup_1 = $9, setup_2 = $10, gave_up = $11, updated_at = now()
            where id = $1`,
            [game.id, after.round, after.roundId, after.firstSeat, JSON.stringify(after.moves), after.winner, after.rematchBy,
                after.version, ...after.setups.map(setup => (setup === null ? null : JSON.stringify(setup))), after.gaveUp]);
        if (game.winner === null && after.winner !== null) await addToRecords(client, after);
        await client.query('commit');
        return after;
    } catch (error) {
        await client.query('rollback').catch(() => {}); // the connection itself may be what failed
        throw error;
    } finally {
        client.release();
    }
}

// Counts a finished round for players with accounts, once both have made a move. Written here
// and not sent by the browser, so it can't be made up. Playing yourself doesn't count.
async function addToRecords(client: PoolClient, ended: Game) {
    const { game, players, roundId, moves, winner, gaveUp } = ended;
    if (moves.length < 2 || players[0] === players[1]) return;
    for (const [i, player] of players.entries()) {
        if (!player) continue;
        await client.query(`
            insert into results (player_id, id, game, level, won, is_counted, finished_at)
            values ($1, $2, $3, 'online', $4, true, now())
            on conflict do nothing`, [player, roundId, game, winner === 0 ? null : winner === i + 1]);
    }
    // The leaderboard is only for games between two accounts, as anyone could beat a guest in
    // another window. Giving up early doesn't count there either.
    if (winner && players[0] && players[1] && (!gaveUp || moves.length >= rulesOf(ended).shortest)) {
        await client.query('insert into online_results (id, game, winner, loser) values ($1, $2, $3, $4) on conflict do nothing',
            [roundId, game, players[winner - 1], players[otherSeat(winner) - 1]]);
    }
}

export async function deleteOldGames(pool: Pool): Promise<void> {
    await pool.query(`delete from online_games where updated_at <= now() - ${KEPT_FOR}`);
}
