// Which player names are allowed.
import { englishDataset, englishRecommendedTransformers, RegExpMatcher } from 'obscenity';
import { z } from 'zod';

// 2 to 20 letters and numbers, with single spaces, dots, dashes or underscores between them.
// No @, so it can't be an email address.
export const newName = z.string().max(100).transform(name => name.normalize('NFKC').trim().replace(/\s+/g, ' '))
    .pipe(z.string().min(2).max(20).regex(/^[\p{L}\p{N}][\p{L}\p{M}\p{N}]*([ ._-][\p{L}\p{N}][\p{L}\p{M}\p{N}]*)*$/u));

const matcher = new RegExpMatcher({ ...englishDataset.build(), ...englishRecommendedTransformers });

// No filter catches everything, and this one also refuses a few real names. To take someone
// off the leaderboards by hand, set is_blocked for them in the database.
export function isRude(name: string): boolean {
    const parts = name.split(/[ ._-]/);
    const isSpelledOut = parts.length > 2 && parts.every(part => part.length === 1); // like r.u.d.e
    return matcher.hasMatch(isSpelledOut ? parts.join('') : name);
}
