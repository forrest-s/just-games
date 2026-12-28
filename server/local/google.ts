// A stand-in for Google's sign-in, so accounts can be tried and tested without a Google
// project or an internet connection. It lets anyone sign in as anyone. Never put it online.
import { createHash, createSign, generateKeyPairSync, randomBytes } from 'node:crypto';
import { createServer, type Server } from 'node:http';

export async function startGoogle(port = 0): Promise<{ url: string; server: Server }> {
    const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
    const codes = new Map<string, { email: string; nonce: string; challenge: string; client: string }>();
    let url = '';

    const encode = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url');

    function signToken(claims: object) {
        const text = `${encode({ alg: 'RS256', kid: 'local' })}.${encode(claims)}`;
        return `${text}.${createSign('RSA-SHA256').update(text).sign(privateKey, 'base64url')}`;
    }

    const server = createServer(async (request, response) => {
        const { pathname, searchParams } = new URL(request.url ?? '/', url);
        const json = (value: object, status = 200) => {
            response.writeHead(status, { 'Content-Type': 'application/json' }).end(JSON.stringify(value));
        };

        if (pathname === '/.well-known/openid-configuration') {
            return json({
                issuer: url,
                authorization_endpoint: `${url}/sign-in`,
                token_endpoint: `${url}/token`,
                jwks_uri: `${url}/keys`,
                response_types_supported: ['code'],
                subject_types_supported: ['public'],
                id_token_signing_alg_values_supported: ['RS256'],
                code_challenge_methods_supported: ['S256']
            });
        }
        if (pathname === '/keys') {
            return json({ keys: [{ ...publicKey.export({ format: 'jwk' }), kid: 'local', alg: 'RS256', use: 'sig' }] });
        }
        if (pathname === '/sign-in') {
            const field = (name: string) => searchParams.get(name) ?? '';
            const escape = (text: string) => text.replace(/[&"<>]/g, letter => `&#${letter.charCodeAt(0)};`);
            const hidden = ['redirect_uri', 'state', 'nonce', 'code_challenge', 'client_id']
                .map(name => `<input type="hidden" name="${name}" value="${escape(field(name))}">`).join('');
            return response.writeHead(200, { 'Content-Type': 'text/html' }).end(`<!DOCTYPE html>
                <html lang="en"><title>Stand-in sign-in</title><body style="font: 1.1rem system-ui; padding: 2rem">
                <h1>Stand-in for Google</h1><p>Only for trying the site on your own computer.</p>
                <form action="/finish">${hidden}
                <label>Email <input name="email" type="email" value="ann@example.test"></label>
                <button>Sign in</button> <button name="cancel" value="1">Cancel</button></form>`);
        }
        if (pathname === '/finish') {
            const back = new URL(searchParams.get('redirect_uri') ?? '');
            back.searchParams.set('state', searchParams.get('state') ?? '');
            if (searchParams.has('cancel')) {
                back.searchParams.set('error', 'access_denied');
            } else {
                const code = randomBytes(16).toString('hex');
                codes.set(code, {
                    email: searchParams.get('email') ?? '',
                    nonce: searchParams.get('nonce') ?? '',
                    challenge: searchParams.get('code_challenge') ?? '',
                    client: searchParams.get('client_id') ?? ''
                });
                back.searchParams.set('code', code);
            }
            return response.writeHead(302, { Location: back.href }).end();
        }
        if (pathname === '/token') {
            let body = '';
            for await (const part of request) body += part;
            const form = new URLSearchParams(body);
            const found = codes.get(form.get('code') ?? '');
            codes.delete(form.get('code') ?? '');
            const challenge = createHash('sha256').update(form.get('code_verifier') ?? '').digest('base64url');
            if (!found || found.challenge !== challenge) return json({ error: 'invalid_grant' }, 400);
            const now = Math.floor(Date.now() / 1000);
            return json({
                access_token: 'unused',
                token_type: 'Bearer',
                id_token: signToken({
                    iss: url, aud: found.client, iat: now, exp: now + 300, nonce: found.nonce,
                    sub: `google-${found.email}`, email: found.email
                })
            });
        }
        json({ error: 'not_found' }, 404);
    });

    await new Promise<void>(resolve => { server.listen(port, '127.0.0.1', resolve); });
    const address = server.address();
    url = `http://localhost:${typeof address === 'object' ? address?.port : port}`;
    return { url, server };
}
