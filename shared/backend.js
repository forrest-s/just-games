// Accounts. This is the only file that calls the API, which is in server/.
JG.backend = (() => {
    const liveUrl = 'https://games-api.modestmightweb.com'; // the API's public address. Leave it empty to hide signing in on the live site
    const url = location.hostname === 'localhost' ? 'http://localhost:3000' : liveUrl;
    const TIMEOUT = 90 * 1000; // ms, in case the server is busy or restarting
    const secretKey = 'justgames:sign-in'; // kept only while the player is at Google

    // An answer from the API that isn't a success. `status` is its HTTP status.
    class ApiError extends Error {
        constructor(status, message) {
            super(message);
            this.status = status;
        }
    }

    async function call(method, path, body, { isGuest = false } = {}) {
        const token = isGuest ? undefined : JG.account.read()?.token;
        const response = await fetch(url + path, {
            method,
            headers: {
                ...(token && { Authorization: `Bearer ${token}` }),
                ...(body !== undefined && { 'Content-Type': 'application/json' })
            },
            body: JSON.stringify(body),
            signal: AbortSignal.timeout(TIMEOUT)
        });
        if (response.status === 204) return null;
        const answer = await response.json();
        if (response.ok) return answer;
        // Only the API saying so means the player is signed out. Losing the connection doesn't.
        if (response.status === 401 && token) JG.account.expire(token);
        throw new ApiError(response.status, answer.error);
    }

    const encode = bytes => btoa(String.fromCharCode(...bytes))
        .replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '');

    // Saves hold every move for undo, so they shrink about 40 times when compressed.
    const through = (data, stream) => new Response(new Blob([data]).stream().pipeThrough(stream));

    async function compress(value) {
        const bytes = new Uint8Array(await through(JSON.stringify(value), new CompressionStream('gzip')).arrayBuffer());
        return btoa(Array.from(bytes, byte => String.fromCharCode(byte)).join(''));
    }

    const expand = text =>
        through(Uint8Array.from(atob(text), letter => letter.charCodeAt(0)), new DecompressionStream('gzip')).json();

    // Asks as the signed-in player, or as a guest if there isn't one or their session has ended.
    async function callAsAnyone(method, path, body) {
        try {
            return await call(method, path, body, { isGuest: Boolean(JG.account.read()?.isExpired) });
        } catch (error) {
            if (error.status !== 401) throw error;
            return call(method, path, body, { isGuest: true });
        }
    }

    return {
        // Google needs a web address to come back to, so this is off when opened as a file.
        isAvailable: url !== '' && location.protocol.startsWith('http'),

        // Leaves for Google, which returns to the Account page.
        async signIn() {
            const secret = encode(crypto.getRandomValues(new Uint8Array(32)));
            const challenge = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(secret));
            sessionStorage.setItem(secretKey, secret);
            location.assign(`${url}/auth/google?challenge=${encode(new Uint8Array(challenge))}`);
        },

        // Finishes signing in, on return from Google. Returns the new session, or null if the
        // player wasn't signing in. Throws if it didn't work.
        async finishSignIn() {
            const query = new URLSearchParams(location.search);
            const code = query.get('code');
            if (!code && !query.has('error')) return null;
            // Don't leave a used code or an old error in the address.
            history.replaceState(null, '', location.pathname);
            const secret = sessionStorage.getItem(secretKey);
            sessionStorage.removeItem(secretKey);
            if (!code || !secret) throw new Error('Not signed in');
            const { token, player } = await call('POST', '/auth/session', { code, secret });
            return { token, ...player };
        },

        getPlayer: () => call('GET', '/me'),
        rename: name => call('PATCH', '/me', { name }),
        setListed: isListed => call('PATCH', '/me', { isListed }), // on the leaderboards
        signOut: () => call('DELETE', '/auth/session'),
        deleteAccount: () => call('DELETE', '/me'),

        getRecords: () => call('GET', '/records'),
        clearRecords: () => call('DELETE', '/records'),
        sendResults: results => call('POST', '/results', results),
        importRecords: batch => call('POST', '/record-imports', batch),

        getLeaderboards: () => callAsAnyone('GET', '/leaderboards'),
        getDaily: () => call('GET', '/daily'),
        sendDailyGuess: guess => call('POST', '/daily/guesses', guess), // { day, number, guess }

        // Online games. Creating one returns { code, token }, and joining one { token }.
        onlineUrl: `${url.replace(/^http/, 'ws')}/online`,
        createGame: game => callAsAnyone('POST', '/online/games', { game }), // the game's id
        findInvite: code => call('GET', `/online/games/${encodeURIComponent(code)}`, undefined, { isGuest: true }),
        joinGame: code => callAsAnyone('POST', `/online/games/${encodeURIComponent(code)}/join`),

        // `known` is the revision this browser has of each save, by key.
        async getSaves(known) {
            const list = Object.entries(known).map(([key, revision]) => `${key}:${revision}`).join(',');
            const saves = await call('GET', `/saves?known=${encodeURIComponent(list)}`);
            return Promise.all(saves.map(async save => ({ ...save, data: await expand(save.data) })));
        },
        sendSave: async (key, save) => call('PUT', `/saves/${key}`, { ...save, data: await compress(save.data) })
    };
})();
