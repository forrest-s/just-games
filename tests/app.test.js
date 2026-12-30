// Installing the site as an app, and the copy kept for playing offline.
const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const { describe, test } = require('node:test');
const vm = require('node:vm');

const root = path.join(__dirname, '..');
const site = 'https://site.test/just-games/';
const read = file => fs.readFileSync(path.join(root, file));
// Files not added to git yet count too.
const siteFiles = execFileSync('git', ['ls-files', '--cached', '--others', '--exclude-standard'], { cwd: root, encoding: 'utf8' })
    .trim().split('\n').filter(file => !/^(server|tests|\.github)\//.test(file) && fs.existsSync(path.join(root, file)));

// Runs sw.js with stand-ins for the network and the browser's cache.
function startWorker() {
    const stored = new Map();
    const network = { isDown: false, status: 200, broken: null, version: '', requests: 0 };
    const handlers = {};
    const cache = {
        put: async (url, response) => { stored.set(url, await response.text()); },
        keys: async () => [...stored.keys()].map(url => ({ url })),
        delete: async url => stored.delete(url)
    };
    const worker = {
        URL, Response, Map, Date: { now: () => worker.now }, now: 1_000_000_000,
        setTimeout: (run, _ms, value) => { if (network.isSlow) setImmediate(run, value); },
        location: `${site}sw.js`,
        skipWaiting() {}, clients: { claim() {} },
        addEventListener: (name, handler) => { handlers[name] = handler; },
        importScripts: file => vm.runInContext(read(file).toString(), worker),
        caches: {
            open: async () => cache,
            match: async url => (stored.has(url) ? new Response(stored.get(url)) : undefined)
        },
        async fetch(request) {
            const url = request.url ?? request;
            network.requests++;
            if (network.isDown) throw new TypeError('Failed to fetch');
            if (network.isSlow && request.url) return new Promise(() => {});
            const file = url.slice(site.length) || 'index.html';
            if (url.endsWith(network.broken)) return new Response('', { status: 404 });
            if (network.status !== 200) return new Response('error page', { status: network.status });
            return fs.existsSync(path.join(root, file)) ? new Response(read(file).toString() + network.version) : new Response('', { status: 404 });
        }
    };
    worker.self = worker;
    vm.createContext(worker);
    vm.runInContext(read('sw.js').toString(), worker);

    const send = async (name, event = {}) => {
        const waits = [];
        let answer;
        handlers[name]({ ...event, waitUntil: promise => waits.push(promise), respondWith: promise => { answer = promise; } });
        const response = await answer;
        await Promise.all(waits);
        return response;
    };
    const get = (url, { method = 'GET', mode = 'navigate' } = {}) =>
        send('fetch', { request: { url: url.startsWith('http') ? url : site + url, method, mode } });
    return { worker, network, stored, send, get, install: () => send('install') };
}

describe('the app', () => {
    test('every page links to the icons and the settings', () => {
        const pages = siteFiles.filter(file => file.endsWith('.html'));
        assert.ok(pages.length >= 30);
        for (const page of pages) {
            const html = read(page).toString();
            const links = ['icon', 'apple-touch-icon', 'manifest'].map(rel => html.match(new RegExp(`<link rel="${rel}" href="([^"]+)"`))?.[1]);
            for (const link of links) assert.ok(link && fs.existsSync(path.join(root, path.dirname(page), link)), `${page}: ${link}`);
        }
    });

    test('the settings name icons of the right size', () => {
        const { icons, start_url: start } = JSON.parse(read('manifest.webmanifest'));
        assert.ok(fs.existsSync(path.join(root, start)));
        for (const { src, sizes, type } of icons) {
            const file = read(src);
            if (type === 'image/png') assert.equal(`${file.readUInt32BE(16)}x${file.readUInt32BE(20)}`, sizes, src);
        }
    });
});

describe('the offline copy', () => {
    test('has every page, script and style', async () => {
        const { stored, install } = startWorker();
        await install();
        const needed = siteFiles.filter(file => /\.(html|js|css)$/.test(file) && file !== 'sw.js');
        assert.deepEqual(needed.filter(file => !stored.has(site + file)), []);
        assert.ok(needed.length > 100);
    });

    test('is only used when the site can\'t be reached, or is very slow', async () => {
        const { network, install, get } = startWorker();
        await install();
        network.version = 'new';
        const text = async (...request) => (await get(...request)).text();
        assert.match(await text('games/pig/index.html'), /new$/);
        for (const problem of [{ isDown: true }, { isSlow: true }, { status: 503 }]) {
            Object.assign(network, { isDown: false, isSlow: false, status: 200 }, problem);
            assert.match(await text('games/pig/index.html?from=home'), /<\/html>\s*$/, JSON.stringify(problem));
            assert.match(await text(''), /Just Games/);
            assert.match(await text('shared/core.js', { mode: 'no-cors' }), /window\.JG/);
        }
    });

    test('is replaced when it\'s an hour old, but kept if that fails', async () => {
        const { worker, network, stored, install, get } = startWorker();
        await install();
        const copy = () => stored.get(`${site}shared/core.js`);
        const old = copy();
        stored.set(`${site}games/removed/index.html`, 'gone from the site');
        network.version = 'new';
        await get('index.html');
        assert.equal(copy(), old);

        worker.now += 61 * 60 * 1000;
        network.broken = 'games/pig/script.js';
        await get('index.html');
        assert.equal(copy(), old);
        assert.equal(stored.get(`${site}index.html`), read('index.html').toString()); // all or nothing

        network.broken = null;
        await get('index.html');
        assert.equal(copy(), `${old}new`);
        assert.ok(!stored.has(`${site}games/removed/index.html`));
        const { requests } = network;
        await get('index.html');
        assert.equal(network.requests, requests + 1);
    });

    test('leaves the API and anything that changes data alone', async () => {
        const { get } = startWorker();
        assert.equal(await get('https://games-api.modestmightweb.com/records'), undefined);
        assert.equal(await get('https://site.test/another-project/'), undefined);
        assert.equal(await get('index.html', { method: 'POST' }), undefined);
    });
});
