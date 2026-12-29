// The rules of Five Letters. The server has its own copy for the daily word, in
// server/src/five-letters.ts, and a test makes sure they always agree.
JG.fiveLetters = {
    LENGTH: 5,
    GUESSES: 6,

    // Marks each letter of a guess 'right', 'close' or 'no'.
    markGuess(guess, answer) {
        const marks = Array(this.LENGTH).fill('no');
        const left = [...answer]; // letters of the answer not yet matched
        for (let i = 0; i < this.LENGTH; i++) {
            if (guess[i] === answer[i]) {
                marks[i] = 'right';
                left[i] = null;
            }
        }
        for (let i = 0; i < this.LENGTH; i++) {
            const match = left.indexOf(guess[i]);
            if (marks[i] === 'no' && match >= 0) {
                marks[i] = 'close';
                left[match] = null;
            }
        }
        return marks;
    }
};
