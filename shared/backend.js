// Accounts. This is the only file that knows they are kept by Supabase, so moving to another
// service means rewriting this file and nothing else.
JG.backend = (() => {
    // Both of these are meant to be public. The access rules in supabase/migrations are what
    // protect players' data. The secret key must never be put here.
    const url = '';
    const publishableKey = '';

    const accountPage = `${JG.root}account.html`;
    const sessionKey = `${JG.storage.prefix}session`;
    let client = null;

    // The library is only loaded once something needs it, so games open just as fast.
    function connect() {
        client ??= new Promise((resolve, reject) => {
            const script = document.createElement('script');
            script.src = `${JG.root}shared/vendor/supabase.js`;
            script.onload = () => resolve(supabase.createClient(url, publishableKey, {
                auth: { flowType: 'pkce', storageKey: sessionKey }
            }));
            script.onerror = () => {
                client = null; // so trying again can work
                script.remove();
                reject(new Error("The sign-in code didn't load"));
            };
            document.head.append(script);
        });
        return client;
    }

    // Forgets the session in this browser, even if the server can't be reached.
    async function signOut() {
        try {
            const { auth } = await connect();
            await auth.signOut({ scope: 'local' }); // other devices stay signed in
        } finally {
            localStorage.removeItem(sessionKey);
        }
    }

    return {
        // Google needs a web address to come back to, so this is off when opened as a file.
        isAvailable: url !== '' && location.protocol.startsWith('http'),

        // Leaves for Google, which returns to the Account page.
        async signIn() {
            const { auth } = await connect();
            const { error } = await auth.signInWithOAuth({
                provider: 'google',
                // Always asks which Google account to use, for people who share a computer.
                options: { redirectTo: accountPage, queryParams: { prompt: 'select_account' } }
            });
            if (error) throw error;
        },

        // Finishes signing in, on return from Google. Throws if that didn't work.
        async finishSignIn() {
            const { auth } = await connect();
            const { error } = await auth.initialize();
            // Don't leave a used code or an old error in the address.
            if (location.search) history.replaceState(null, '', location.pathname);
            if (error) throw error;
        },

        // Who is signed in, as { id, email }, or null.
        async currentPlayer() {
            const service = await connect();
            const { data: { session }, error } = await service.auth.getSession();
            if (error) throw error;
            if (!session) return null;

            const { data: id, error: playerError, status } = await service.rpc('current_player');
            // 23503: the account was deleted on another device. 401: the session was refused.
            if (playerError?.code === '23503' || status === 401) {
                await signOut();
                return null;
            }
            if (playerError) throw playerError;
            return { id, email: session.user.email };
        },

        signOut,

        // Deletes the account and everything stored with it, for good.
        async deleteAccount() {
            const { error } = await (await connect()).rpc('delete_account');
            if (error) throw error;
            await signOut();
        }
    };
})();
