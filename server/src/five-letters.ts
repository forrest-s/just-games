// The rules of Five Letters, for the daily word. The site has its own copy in
// games/five-letters/rules.js, and a test makes sure they always agree.
import { readFileSync } from 'node:fs';

export const LENGTH = 5;
export const GUESSES = 6;

export type Mark = 'right' | 'close' | 'no';

// The site's own list, so there is only one to look after.
const file = readFileSync(new URL('../../games/five-letters/words.js', import.meta.url), 'utf8');
export const words = file.split('`')[1]?.trim().split(/\s+/) ?? [];
if (words.length < 300 || !words.every(word => /^[a-z]{5}$/.test(word))) throw new Error('The word list is not right');

export function markGuess(guess: string, answer: string): Mark[] {
    const marks = Array<Mark>(LENGTH).fill('no');
    const left: (string | null)[] = [...answer]; // letters of the answer not yet matched
    for (let i = 0; i < LENGTH; i++) {
        if (guess[i] !== answer[i]) continue;
        marks[i] = 'right';
        left[i] = null;
    }
    for (let i = 0; i < LENGTH; i++) {
        const match = left.indexOf(guess[i]!);
        if (marks[i] === 'right' || match < 0) continue;
        marks[i] = 'close';
        left[match] = null;
    }
    return marks;
}
