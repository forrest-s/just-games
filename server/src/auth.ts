// Signing in with Google, and recognising players afterwards.
//
// The site and the API are on different domains, where browsers often block cookies, so the
// site sends a token with each request instead. Signing in goes:
//   1. The site makes up a secret and opens GET /auth/google with a hash of it, the challenge.
//   2. Google confirms who the player is and returns to GET /auth/google/callback.
//   3. That returns to the site with a code, which works once.
//   4. The site swaps the code and its secret for a token at POST /auth/session.
import { createHash, randomBytes } from 'node:crypto';
import { type NextFunction, type Request, type Response, Router } from 'express';
import * as google from 'openid-client';
import type { Pool } from 'pg';
import { z } from 'zod';
import type { Config } from './config.ts';
import { HttpError } from './errors.ts';

const COOKIE = 'just_games_sign_in';
const SIGN_IN_TIME = 10 * 60 * 1000; // ms to finish on Google's page

export const hash = (text: string) => createHash('sha256').update(text).digest();
export const randomText = () => randomBytes(32).toString('base64url');

export type Player = { id: string; email: string; name: string | null; isListed: boolean };

// The columns that make one.
export const PLAYER = 'players.id, players.email, players.name, players.is_listed as "isListed"';

// The player a request comes from. Only for routes behind requirePlayer.
export const playerOf = (response: Response): Player => response.locals.player as Player;

const tokenOf = (request: Request) => /^Bearer (.+)$/.exec(request.get('authorization') ?? '')?.[1];

// Who a request is from, or null for a guest. Throws if it has a token that doesn't work.
export async function findPlayer(pool: Pool, request: Request): Promise<Player | null> {
    const token = tokenOf(request);
    if (!token) return null;
    const { rows } = await pool.query(`
        select ${PLAYER}, last_used_at < now() - interval '1 day' as is_old
        from sessions join players on players.id = player_id
        where token_hash = $1 and last_used_at > now() - interval '90 days'`, [hash(token)]);
    const { is_old: isOld, ...player } = rows[0] ?? {};
    if (!player.id) throw new HttpError(401, 'Not signed in');
    if (isOld) await pool.query('update sessions set last_used_at = now() where token_hash = $1', [hash(token)]);
    return player;
}

// Turns away anyone who isn't signed in.
export const requirePlayer = (pool: Pool) => async (request: Request, response: Response, next: NextFunction) => {
    const player = await findPlayer(pool, request);
    if (!player) throw new HttpError(401, 'Not signed in');
    response.locals.player = player;
    next();
};

export function authRoutes(config: Config, pool: Pool): Router {
    const router = Router();
    const callback = new URL('/auth/google/callback', config.API_URL);
    const isSecure = callback.protocol === 'https:';
    const cookieOptions = { httpOnly: true, secure: isSecure, sameSite: 'lax', path: '/auth/google' } as const;

    // Google's addresses and keys, fetched the first time they are needed.
    let provider: Promise<google.Configuration> | null = null;
    function findProvider() {
        const issuer = new URL(config.GOOGLE_ISSUER);
        const execute = issuer.protocol === 'http:' ? [google.allowInsecureRequests] : []; // only when testing
        provider ??= google.discovery(issuer, config.GOOGLE_CLIENT_ID, config.GOOGLE_CLIENT_SECRET, undefined, { execute })
            .catch(error => {
                provider = null; // so the next try can work
                throw error;
            });
        return provider;
    }

    // Always the site's own Account page, so a link can't send a player anywhere else.
    function returnToSite(response: Response, name: 'code' | 'error', value: string) {
        const page = new URL('account.html', config.SITE_URL);
        page.searchParams.set(name, value);
        response.redirect(page.href);
    }

    router.get('/google', async (request, response) => {
        const challenge = z.string().regex(/^[\w-]{43}$/).parse(request.query.challenge);
        const attempt = { state: randomText(), nonce: randomText(), verifier: randomText(), challenge };
        const url = google.buildAuthorizationUrl(await findProvider(), {
            redirect_uri: callback.href,
            scope: 'openid email',
            state: attempt.state,
            nonce: attempt.nonce,
            code_challenge: await google.calculatePKCECodeChallenge(attempt.verifier),
            code_challenge_method: 'S256',
            prompt: 'select_account' // always asks, for people who share a computer
        });
        // Remembered by this browser, so nobody can be sent a link that finishes someone else's sign-in.
        response.cookie(COOKIE, new URLSearchParams(attempt).toString(), { ...cookieOptions, maxAge: SIGN_IN_TIME });
        response.redirect(url.href);
    });

    router.get('/google/callback', async (request, response) => {
        const cookie = request.get('cookie')?.split('; ').find(part => part.startsWith(`${COOKIE}=`));
        const attempt = new URLSearchParams(decodeURIComponent(cookie?.slice(COOKIE.length + 1) ?? ''));
        response.clearCookie(COOKIE, cookieOptions);

        let claims: google.IDToken | undefined;
        try {
            const tokens = await google.authorizationCodeGrant(
                await findProvider(),
                new URL(request.originalUrl, config.API_URL),
                {
                    expectedState: attempt.get('state') ?? '',
                    expectedNonce: attempt.get('nonce') ?? '',
                    pkceCodeVerifier: attempt.get('verifier') ?? '',
                    idTokenExpected: true
                }
            );
            claims = tokens.claims();
        } catch (error) {
            // Pressing Cancel on Google's page also ends up here.
            console.error('A sign-in failed:', error instanceof Error ? error.message : error);
        }
        const challenge = attempt.get('challenge');
        if (!claims || typeof claims.email !== 'string' || !challenge) return returnToSite(response, 'error', 'failed');

        const code = randomText();
        await pool.query(`
            with player as (
                insert into players (google_id, email) values ($1, $2)
                on conflict (google_id) do update set email = excluded.email
                returning id
            )
            insert into sign_in_codes (code_hash, player_id, challenge) select $3, id, $4 from player`,
            [claims.sub, claims.email, hash(code), challenge]);
        returnToSite(response, 'code', code);
    });

    const exchange = z.object({ code: z.string().max(100), secret: z.string().max(100) });

    router.post('/session', async (request, response) => {
        const { code, secret } = exchange.parse(request.body);
        // Deleted whether or not the secret is right, so nobody gets a second guess.
        const { rows } = await pool.query(`
            delete from sign_in_codes where code_hash = $1
            returning player_id, challenge, created_at > now() - interval '1 minute' as is_fresh`, [hash(code)]);
        const found = rows[0];
        if (!found?.is_fresh || found.challenge !== hash(secret).toString('base64url')) {
            throw new HttpError(401, 'That sign-in has expired');
        }
        const token = randomText();
        await pool.query('insert into sessions (token_hash, player_id) values ($1, $2)', [hash(token), found.player_id]);
        // Only the 20 used most recently are kept, so signing in can't be used to fill the database.
        await pool.query(`
            delete from sessions where player_id = $1 and token_hash not in (
                select token_hash from sessions where player_id = $1 order by last_used_at desc limit 20
            )`, [found.player_id]);
        // A good moment to clear out ones that no longer work.
        await pool.query("delete from sessions where last_used_at < now() - interval '90 days'");
        await pool.query("delete from sign_in_codes where created_at < now() - interval '1 minute'");
        const player = await pool.query(`select ${PLAYER} from players where id = $1`, [found.player_id]);
        response.status(201).json({ token, player: player.rows[0] });
    });

    // Signs out this browser. Others stay signed in.
    router.delete('/session', requirePlayer(pool), async (request, response) => {
        await pool.query('delete from sessions where token_hash = $1', [hash(tokenOf(request)!)]);
        response.sendStatus(204);
    });

    return router;
}
