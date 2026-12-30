// Lets the site be installed as an app and played without a connection. The browser runs this
// file in the background, apart from any page.
//
// With a connection, everything comes from the site as usual, so updates show up straight away.
// The copy kept here is only for when there is no connection. All of it is replaced together,
// so that old and new files don't get mixed.
self.JG = {};
importScripts('shared/games.js');

// Other projects on the same address share this storage, so the name has to be our own.
const CACHE = 'just-games';
const REFRESH_AFTER = 60 * 60 * 1000; // ms
const PATIENCE = 5 * 1000; // ms to wait for a slow connection before using the copy

// Every page, apart from each game's own. The tests check that none are missing. What the pages
// use is found by reading them.
const PAGES = [
    'index.html', 'records.html', 'leaderboards.html', 'account.html', 'privacy.html',
    'games/four-in-a-row/online.html', 'games/checkers/online.html', 'games/sea-battle/online.html',
    'games/five-letters/daily.html'
];

const root = new URL('./', self.location).href;
const refreshedKey = `${root}refreshed`; // not a real file. Holds when the copy was made

// Reads each file to the end, because browsers only allow a few unfinished downloads at once.
async function download(url) {
    const response = await fetch(url, { cache: 'no-cache' });
    if (!response.ok) throw new Error(`${response.status} for ${url}`);
    return { body: await response.text(), type: response.headers.get('Content-Type') ?? '' };
}

// Downloads the whole site, then replaces the copy with it. If anything fails, the old copy stays.
async function refresh() {
    const files = new Map();
    const parts = new Set();
    const pages = [...PAGES, ...JG.games.filter(game => game.ready).map(game => `games/${game.id}/index.html`)];
    await Promise.all(pages.map(async page => {
        const url = new URL(page, root).href;
        const file = await download(url);
        files.set(url, file);
        for (const [, link] of file.body.matchAll(/<(?:script|link)\b[^>]*?\b(?:src|href)="([^"]+\.(?:js|css|svg|webmanifest))"/g)) {
            parts.add(new URL(link, url).href);
        }
    }));
    await Promise.all([...parts].filter(url => url.startsWith(root)).map(async url => files.set(url, await download(url))));

    const cache = await caches.open(CACHE);
    for (const [url, { body, type }] of files) await cache.put(url, new Response(body, { headers: { 'Content-Type': type } }));
    for (const { url } of await cache.keys()) if (!files.has(url)) await cache.delete(url);
    await cache.put(refreshedKey, new Response(String(Date.now())));
}

let refreshing = null;

async function refreshIfOld() {
    const saved = await caches.match(refreshedKey, { cacheName: CACHE });
    if (saved && Date.now() - Number(await saved.text()) < REFRESH_AFTER) return;
    refreshing ??= refresh().finally(() => { refreshing = null; });
    await refreshing.catch(() => {}); // tries again on the next page
}

const findCopy = url => {
    const address = new URL(url);
    if (address.pathname.endsWith('/')) address.pathname += 'index.html';
    return caches.match(address.origin + address.pathname, { cacheName: CACHE });
};

async function answer(request) {
    const live = fetch(request);
    live.catch(() => {}); // handled below, unless the copy has already been used
    const copy = await findCopy(request.url);
    if (!copy) return live;
    const slow = new Promise(resolve => { setTimeout(resolve, PATIENCE, copy); });
    const working = live.then(response => (response.status >= 500 ? copy : response)); // the site may be down
    return Promise.race([working, slow]).catch(() => copy);
}

self.addEventListener('install', event => {
    self.skipWaiting();
    event.waitUntil(refresh());
});
self.addEventListener('activate', event => event.waitUntil(self.clients.claim()));

self.addEventListener('fetch', event => {
    const { request } = event;
    // Leaves the API and anything else outside the site alone.
    if (request.method !== 'GET' || !request.url.startsWith(root)) return;
    event.respondWith(answer(request));
    if (request.mode === 'navigate') event.waitUntil(refreshIfOld());
});
