// The games that can be played online, and how the server checks each one. In all of them, two
// players take turns making one move.
import { readFileSync } from 'node:fs';
import { HttpError } from './errors.ts';
import { COLUMNS, isFull, otherSeat, type Seat, turnAfter, winnerOf } from './four-in-a-row.ts';

export type State = { moves: unknown[]; firstSeat: Seat; setups: [unknown, unknown] };

export type BoardGame = {
    // Fewer moves than this don't count on the leaderboard if the game ends by giving up.
    shortest: number;
    // For games where both players set something up first: whether this is allowed.
    isSetup?: (setup: unknown) => boolean;
    // Throws if the next player can't make this move. Otherwise returns who has won after it:
    // 0 for a draw, or null if it isn't over.
    play(state: State, move: unknown): Seat | 0 | null;
    // Anything else a player needs, and is allowed to see.
    view?: (state: State, seat: Seat, isOver: boolean) => object;
};

const notAllowed = (message = "That move isn't allowed") => new HttpError(400, message);

// These two keep their rules in one file, which the site and the server both run.
function loadRules<Rules>(file: string, name: string): Rules {
    const JG: Record<string, unknown> = {};
    new Function('JG', readFileSync(new URL(`../../games/${file}`, import.meta.url), 'utf8'))(JG);
    return JG[name] as Rules;
}

type CheckersState = { cells: number[]; turn: Seat; winner: Seat | 0 | null };
const checkers = loadRules<{
    legalMoves(cells: number[], player: Seat): number[][];
    play(state: CheckersState, path: number[]): CheckersState;
    replay(moves: number[][], firstPlayer: Seat): CheckersState;
}>('checkers/rules.js', 'checkers');

type Fleet = [number, boolean][];
const seaBattle = loadRules<{
    isValidFleet(fleet: unknown): boolean;
    isBeaten(shots: number[], fleet: Fleet): boolean;
    view(state: { moves: number[]; first: Seat; fleets: [unknown, unknown] }, seat: Seat, isOver: boolean): object;
}>('sea-battle/rules.js', 'seaBattle');

export const boardGames: Record<string, BoardGame> = {
    'four-in-a-row': {
        shortest: 7,
        play({ moves, firstSeat }, column) {
            if (!Number.isInteger(column) || (column as number) < 0 || (column as number) >= COLUMNS) throw notAllowed();
            if (isFull(moves as number[], column as number)) throw notAllowed('That column is full');
            return winnerOf([...moves, column] as number[], firstSeat);
        }
    },

    checkers: {
        shortest: 20,
        play({ moves, firstSeat }, path) {
            const state = checkers.replay(moves as number[][], firstSeat);
            const isLegal = checkers.legalMoves(state.cells, state.turn).some(move => String(move) === String(path));
            if (!Array.isArray(path) || !isLegal) throw notAllowed();
            return checkers.play(state, path).winner;
        }
    },

    'sea-battle': {
        shortest: 20,
        isSetup: seaBattle.isValidFleet,
        play({ moves, firstSeat, setups }, cell) {
            if (!Number.isInteger(cell) || (cell as number) < 0 || (cell as number) >= 100) throw notAllowed();
            const seat = turnAfter(moves.length, firstSeat);
            const shots = [...moves.filter((_, i) => turnAfter(i, firstSeat) === seat), cell] as number[];
            if (new Set(shots).size < shots.length) throw notAllowed('You already fired there');
            return seaBattle.isBeaten(shots, setups[otherSeat(seat) - 1] as Fleet) ? seat : null;
        },
        view: ({ moves, firstSeat, setups }, seat, isOver) =>
            seaBattle.view({ moves: moves as number[], first: firstSeat, fleets: setups }, seat, isOver)
    }
};
