// Runs the site's own scripts outside a browser, so tests check the code players get.
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.join(__dirname, '..');

// A stand-in for the browser's localStorage, where Object.keys() lists what is saved.
// `saved` holds what is in it at the start, by key.
function createLocalStorage(saved = {}) {
    const methods = {
        getItem: key => (Object.hasOwn(items, key) ? items[key] : null),
        setItem: (key, value) => { items[key] = String(value); },
        removeItem: key => { delete items[key]; }
    };
    const items = Object.create(methods);
    for (const [key, value] of Object.entries(saved)) items[`justgames:${key}`] = JSON.stringify(value);
    return items;
}

// Opens a "page" with the records code on it and returns its JG object.
// Passing the same `localStorage` again is like reloading the page. `files` are more shared
// scripts to run, and `browser` adds to or replaces what the page can see.
function openPage({ saved, localStorage = createLocalStorage(saved), files = [], browser = {} } = {}) {
    const page = {
        URL, URLSearchParams, TextEncoder, AbortSignal, Event, console, crypto, setTimeout, clearTimeout, setInterval, atob, btoa,
        Blob, CompressionStream, DecompressionStream, Response,
        localStorage,
        document: {
            currentScript: { src: 'http://localhost/shared/core.js' }, title: 'Test | Just Games', hidden: false,
            addEventListener() {}
        },
        location: new URL('http://localhost/'),
        navigator: {},
        addEventListener() {},
        dispatchEvent() {},
        ...browser
    };
    page.window = page;
    vm.createContext(page);
    for (const file of ['core', 'timer', 'records', 'games', ...files]) {
        const name = path.join(root, 'shared', `${file}.js`);
        vm.runInContext(fs.readFileSync(name, 'utf8'), page, { filename: name });
    }
    return page.JG;
}

// Objects made inside the page never strictly equal ones made in a test, so compare copies.
const copy = value => JSON.parse(JSON.stringify(value));

module.exports = { copy, createLocalStorage, openPage };
