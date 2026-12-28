// The rules of Four in a Row, for checking online games. The site has its own copy in
// games/four-in-a-row/computer.js, and a test makes sure they always agree.
export const COLUMNS = 7;
export const ROWS = 6;

export type Seat = 1 | 2;
export const otherSeat = (seat: Seat): Seat => (seat === 1 ? 2 : 1);

// Whose turn it is after this many moves.
export const turnAfter = (moves: number, firstSeat: Seat): Seat => (moves % 2 === 0 ? firstSeat : otherSeat(firstSeat));

export const isFull = (moves: number[], column: number) => moves.filter(other => other === column).length >= ROWS;

// Who has won after these moves, given as columns: 0 for a draw, or null if the game isn't over.
// Only looks for lines through the last disc, so the moves before it must not have won.
export function winnerOf(moves: number[], firstSeat: Seat): Seat | 0 | null {
    const heights = Array<number>(COLUMNS).fill(0);
    const board = new Map<string, Seat>();
    let last = { column: 0, row: 0, seat: firstSeat };
    moves.forEach((column, i) => {
        last = { column, row: heights[column]!++, seat: turnAfter(i, firstSeat) };
        board.set(`${column},${last.row}`, last.seat);
    });
    if (moves.length === 0) return null;

    const count = (across: number, up: number): number => {
        let length = 0;
        while (board.get(`${last.column + across * (length + 1)},${last.row + up * (length + 1)}`) === last.seat) length++;
        return length;
    };
    for (const [across, up] of [[1, 0], [0, 1], [1, 1], [1, -1]] as const) {
        if (count(across, up) + 1 + count(-across, -up) >= 4) return last.seat;
    }
    return moves.length === COLUMNS * ROWS ? 0 : null;
}
