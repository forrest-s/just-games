// The site's own syncing code against the real API, as several devices with one account.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { after, before, beforeEach, describe, test } from 'node:test';
import { startApi } from './helpers.ts';

const { openPage, copy, createLocalStorage } = createRequire(import.meta.url)('../../tests/load.js');

let api: Awaited<ReturnType<typeof startApi>>;
let email = '';
let players = 0;
before(async () => { api = await startApi(); });
after(() => api.stop());
beforeEach(() => { email = `player-${players++}@example.test`; });

// A browser signed in to the account. `open` opens a page in it, on a game if one is named.
// `own` is what the account already has saved in it.
async function createDevice({ guest = {}, own = {} } = {}) {
    const localStorage = createLocalStorage(guest);
    const { token, player } = await api.signIn(email);
    localStorage.setItem('justgames:session', JSON.stringify({ token, ...player }));
    for (const [key, value] of Object.entries(own)) {
        localStorage.setItem(`justgames:${player.id}:${key}`, JSON.stringify(value));
    }
    const device = {
        localStorage,
        token,
        isOnline: true,
        losesAnswers: false, // requests arrive, but the answers don't
        answer: true, // to any question
        questions: [] as string[],
        reloads: 0,
        open(game?: string) {
            const JG = openPage({
                localStorage,
                files: ['appearance', 'backend', 'sync'],
                browser: {
                    console: { ...console, warn() {}, error() {} }, // failing to sync is expected here
                    location: { hostname: 'localhost', protocol: 'http:', reload() { device.reloads++; } },
                    confirm(text: string) {
                        device.questions.push(text);
                        return device.answer;
                    },
                    async fetch(url: string, options: RequestInit) {
                        if (!device.isOnline) throw new TypeError('Offline');
                        const response = await fetch(url.replace('http://localhost:3000', api.url), options);
                        if (device.losesAnswers) throw new TypeError('Connection lost');
                        return response;
                    }
                }
            });
            const state: { now: any } = { now: null };
            let save = () => {};
            if (game) {
                save = JG.storage.keepGame(`${game}.game`, {
                    open(saved: object) { state.now = copy(saved); },
                    newGame() { JG.records.start(game); },
                    getState: () => state.now
                });
            }
            return {
                JG, state, save,
                sync: (): Promise<boolean> => JG.sync.sync(),
                play(next: any) {
                    JG.isInUse = true;
                    state.now = next;
                    save();
                },
                records: () => copy(JG.records.get(game)),
                saved: (key: string) => copy(JG.storage.get(key))
            };
        }
    };
    return device;
}

const wait = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

describe('records', () => {
    test('add up over two devices, including games played offline', async () => {
        const phone = await createDevice();
        const laptop = await createDevice();
        const onPhone = phone.open('freecell');
        const onLaptop = laptop.open('freecell');
        phone.isOnline = false;
        onPhone.JG.records.add('freecell', { won: true, values: { time: 5000, moves: 90 } });
        assert.equal(await onPhone.sync(), false);
        assert.equal(onPhone.records().played, 1); // shown at once

        onLaptop.JG.records.start('freecell');
        onLaptop.JG.records.add('freecell', { won: true, values: { time: 9000, moves: 80 } });
        await onLaptop.sync();
        phone.isOnline = true;
        await onPhone.sync();
        await onLaptop.sync();
        for (const page of [onPhone, onLaptop]) {
            const { played, won, streak, best } = page.records();
            assert.deepEqual([played, won, streak, best], [2, 2, 2, { time: 5000, moves: 80 }]);
        }
    });

    test('are not counted twice when an answer is lost', async () => {
        const device = await createDevice();
        const page = device.open('pig');
        page.JG.records.add('pig', { won: true });
        device.losesAnswers = true;
        assert.equal(await page.sync(), false);
        device.losesAnswers = false;
        await page.sync();
        assert.equal(page.records().played, 1);
        assert.equal(page.JG.sync.isWaiting(), false);
    });

    test('count one game once when it is finished on two devices', async () => {
        const phone = await createDevice();
        const laptop = await createDevice();
        const onPhone = phone.open('freecell');
        onPhone.play({ moves: 5 });
        await onPhone.sync();
        await laptop.open().sync();
        const onLaptop = laptop.open('freecell');
        assert.deepEqual(onLaptop.state.now, { moves: 5 });
        onPhone.JG.records.add('freecell', { won: true });
        onLaptop.JG.records.add('freecell', { won: true });
        await onPhone.sync();
        await onLaptop.sync();
        assert.equal(onLaptop.records().played, 1);
    });

    test("2048 keeps its best, even if a move is undone before it's sent", async () => {
        const page = (await createDevice()).open('2048');
        page.JG.records.start('2048');
        for (const score of [100, 900, 700]) page.JG.records.add('2048', { values: { score } });
        await page.sync();
        assert.equal(page.records().best.score, 900);
    });

    test('arrive for games whose levels are numbers', async () => {
        const page = (await createDevice()).open('solitaire');
        page.JG.records.start('solitaire');
        page.JG.records.add('solitaire', { level: 3, won: true, values: { time: 5000, moves: 100 } });
        assert.equal(await page.sync(), true);
        assert.deepEqual([copy(page.JG.records.get('solitaire', 3)).won, copy(page.JG.records.get('solitaire', 1)).won], [1, 0]);
    });

    test('and games are not held up by a result the server refuses', async () => {
        const page = (await createDevice()).open('golf');
        page.JG.sync.addResult({ id: 'nonsense', game: 'golf', stats: {} });
        page.JG.records.add('golf', { won: true });
        page.play({ moves: 1 });
        assert.equal(await page.sync(), true);
        const other = (await createDevice()).open('golf');
        await other.sync();
        assert.deepEqual([other.records().won, other.saved('golf.game'), page.JG.sync.isWaiting()], [1, { moves: 1 }, false]);
    });

    test('a refused batch of guest records is kept, and holds nothing up', async () => {
        const page = (await createDevice({ guest: { 'records.pig': { all: { played: -5 } } } })).open('golf');
        await page.JG.sync.addGuestData();
        page.play({ moves: 1 });
        assert.equal(await page.sync(), true);
        assert.equal(page.saved('sync.import').records.pig.all.played, -5);
        assert.deepEqual(page.saved('sync.changes'), {});
    });

    test('a game saved before games had IDs is still one game', async () => {
        const device = await createDevice({ own: { '2048.game': { score: 8 }, 'freecell.game': { moves: 5 } } });
        const page = device.open('2048');
        for (const score of [12, 16, 20]) page.JG.records.add('2048', { values: { score } });
        assert.equal(page.saved('sync.results').length, 1);

        const freecell = device.open('freecell');
        for (let i = 0; i < 2; i++) freecell.JG.records.add('freecell', { won: true });
        await freecell.sync();
        assert.equal(freecell.records().played, 1);
    });

    test('a win while syncing is not lost', async () => {
        const page = (await createDevice()).open('pig');
        page.JG.records.add('pig', { won: true });
        const syncing = page.sync();
        page.JG.records.start('pig');
        page.JG.records.add('pig', { won: true });
        await syncing;
        assert.equal(page.records().played, 2);
        await page.sync();
        assert.equal(page.records().played, 2);
    });

    test('a win just after the last result was sent still shows', async () => {
        const page = (await createDevice()).open('pig');
        const { getRecords } = page.JG.backend;
        page.JG.backend.getRecords = async () => {
            const records = await getRecords();
            page.JG.records.add('pig', { won: true });
            return records;
        };
        await page.sync();
        assert.equal(page.records().played, 1);
    });

    test('clear on every device, and stay as they are if the server is away', async () => {
        const phone = await createDevice();
        const laptop = await createDevice();
        const onPhone = phone.open('pig');
        const onLaptop = laptop.open('pig');
        onPhone.JG.records.add('pig', { won: true });
        await onPhone.sync();
        await onLaptop.sync();
        laptop.isOnline = false;
        await assert.rejects(onLaptop.JG.sync.clearRecords());
        assert.equal(onLaptop.records().played, 1);
        laptop.isOnline = true;
        await onLaptop.JG.sync.clearRecords();
        await onPhone.sync();
        assert.equal(onPhone.records().played, 0);
    });
});

describe('saved games', () => {
    test('can be carried on elsewhere, and finished games go away', async () => {
        const phone = await createDevice();
        const laptop = await createDevice();
        const onPhone = phone.open('golf');
        onPhone.play({ moves: 1 });
        await onPhone.sync();
        const onLaptop = laptop.open('golf');
        await onLaptop.sync();
        assert.equal(laptop.reloads, 1); // to show it, since nothing had been played here
        const reopened = laptop.open('golf');
        assert.deepEqual(reopened.state.now, { moves: 1 });
        reopened.play(null);
        await reopened.sync();
        await onPhone.sync();
        assert.equal(phone.open('golf').saved('golf.game'), null);
    });

    test('opening an old copy does not beat a newer one', async () => {
        const phone = await createDevice();
        const laptop = await createDevice();
        const first = laptop.open('sudoku');
        first.play({ moves: 1, elapsed: 10 });
        await first.sync();
        await phone.open().sync();
        const onPhone = phone.open('sudoku');
        onPhone.play({ moves: 7, elapsed: 90 });
        await onPhone.sync();

        const onLaptop = laptop.open('sudoku');
        onLaptop.JG.isInUse = true; // looked around, and let the clock run
        onLaptop.state.now = { moves: 1, elapsed: 500 };
        await onLaptop.sync();
        assert.deepEqual(laptop.questions, []);
        assert.equal(laptop.reloads, 1);
        onLaptop.state.now = { moves: 1, elapsed: 501 };
        onLaptop.save(); // the page closing must not write the old game back
        assert.equal(laptop.open('sudoku').state.now.moves, 7);
        await laptop.open('sudoku').sync();
        await onPhone.sync();
        assert.equal(phone.open('sudoku').state.now.moves, 7);
    });

    // The laptop makes a move before hearing that the phone has a newer game.
    async function disagree(answer: boolean) {
        const phone = await createDevice();
        const laptop = await createDevice();
        const onPhone = phone.open('golf');
        onPhone.play({ from: 'phone' });
        await onPhone.sync();
        const onLaptop = laptop.open('golf');
        onLaptop.play({ from: 'laptop' });
        laptop.answer = answer;
        await onLaptop.sync();
        assert.equal(laptop.questions.length, 1);
        await onPhone.sync();
        return [phone, laptop].map(device => device.open('golf').state.now.from);
    }
    test('ask before replacing a game being played', async () => {
        assert.deepEqual(await disagree(true), ['phone', 'phone']);
    });
    test('and keep it on every device if the player says so', async () => {
        assert.deepEqual(await disagree(false), ['laptop', 'laptop']);
    });

    test('otherwise the copy played most recently wins', async () => {
        const phone = await createDevice();
        const laptop = await createDevice();
        laptop.isOnline = false;
        laptop.open('golf').play({ from: 'laptop' });
        await wait(5);
        const onPhone = phone.open('golf');
        onPhone.play({ from: 'phone' });
        await onPhone.sync();
        laptop.isOnline = true;
        await laptop.open().sync();
        assert.equal(laptop.open('golf').state.now.from, 'phone');

        await wait(5);
        laptop.open('golf').play({ from: 'laptop, later' });
        await laptop.open().sync();
        await phone.open().sync();
        assert.equal(phone.open('golf').state.now.from, 'laptop, later');
        assert.deepEqual([...phone.questions, ...laptop.questions], []);
    });

    test('a lost answer is not mistaken for another device', async () => {
        const device = await createDevice();
        const page = device.open('golf');
        page.play({ moves: 1 });
        await page.sync();
        page.play({ moves: 2 });
        // Records and the first look at saves work, then the answer to the change is lost.
        const { sendSave } = page.JG.backend;
        page.JG.backend.sendSave = async (...parts: unknown[]) => {
            await sendSave(...parts);
            throw new TypeError('Connection lost');
        };
        assert.equal(await page.sync(), false);
        page.JG.backend.sendSave = sendSave;
        page.play({ moves: 3 });
        assert.equal(await page.sync(), true);
        assert.deepEqual([device.questions, device.reloads], [[], 0]);
        const other = await createDevice();
        await other.open().sync();
        assert.equal(other.open('golf').state.now.moves, 3);
    });

    test("blackjack's chips and hand stay together", async () => {
        const phone = await createDevice();
        const laptop = await createDevice();
        const onPhone = phone.open('blackjack');
        onPhone.JG.isInUse = true;
        onPhone.JG.storage.set('blackjack.chips', 900);
        onPhone.play({ bet: 100 });
        await onPhone.sync();
        await laptop.open().sync();
        const onLaptop = laptop.open('blackjack');
        assert.deepEqual([onLaptop.saved('blackjack.chips'), onLaptop.state.now], [900, { bet: 100 }]);
    });

    test('the appearance follows too', async () => {
        const phone = (await createDevice()).open();
        const laptop = (await createDevice()).open();
        phone.JG.isInUse = true;
        phone.JG.storage.set('appearance.theme', 'midnight');
        await phone.sync();
        await laptop.sync();
        assert.equal(laptop.saved('appearance.theme'), 'midnight');
    });
});

describe('what was saved before signing in', () => {
    const word = { all: { played: 3, won: 2, streak: 1, longestStreak: 2, guesses: 7, best: {} } };
    const guest = {
        'records.five-letters': word, 'golf.game': { from: 'guest' }, 'golf.run': { id: 'x', isCounted: false },
        'spider.suits': 4, 'appearance.theme': 'midnight'
    };

    test('is added once, even if the answer is lost, and leaves the guest', async () => {
        const device = await createDevice({ guest });
        const page = device.open();
        await page.sync();
        page.JG.sync.copyAppearance();
        assert.equal(page.saved('appearance.theme'), 'midnight');
        assert.deepEqual(copy(page.JG.sync.guestData()), { records: { 'five-letters': word }, games: ['golf'] });
        await page.JG.sync.addGuestData();
        assert.deepEqual(copy(page.JG.sync.guestData()), { records: {}, games: [] });
        device.losesAnswers = true;
        await page.sync();
        device.losesAnswers = false;
        await page.sync();
        assert.equal(page.JG.sync.isWaiting(), false);

        const other = (await createDevice()).open('five-letters');
        await other.sync();
        assert.deepEqual([other.records().played, other.records().won], [3, 2]);
        assert.equal(other.saved('golf.game').from, 'guest');
        // Only games and records move. The guest keeps their settings.
        assert.deepEqual(Object.keys(device.localStorage).filter(key => key.split(':').length === 2).sort(),
            ['justgames:appearance.theme', 'justgames:session', 'justgames:spider.suits']);
    });

    test("never replaces the account's own games", async () => {
        const first = (await createDevice()).open('golf');
        first.play({ from: 'account' });
        await first.sync();
        const device = await createDevice({ guest });
        const page = device.open();
        await page.sync();
        await page.JG.sync.addGuestData();
        await page.sync();
        assert.equal(page.saved('golf.game').from, 'account');
        assert.equal(JSON.parse(device.localStorage['justgames:golf.game']).from, 'guest');
    });
});

describe('leaving', () => {
    test('signing out removes the account from the browser, and nothing else', async () => {
        const device = await createDevice({ guest: { 'spider.suits': 4 } });
        const page = device.open('golf');
        page.play({ moves: 1 });
        await page.sync();
        page.JG.sync.forgetAccount();
        page.play({ moves: 2 }); // too late to be saved
        assert.deepEqual(Object.keys(device.localStorage), ['justgames:spider.suits']);
    });

    test('an account deleted elsewhere stops syncing, but keeps what was played', async () => {
        const phone = await createDevice();
        const laptop = await createDevice();
        const page = laptop.open('golf');
        await api.sendAs(phone.token)('DELETE', '/me');
        page.play({ moves: 1 });
        assert.equal(await page.sync(), false);
        assert.equal(page.JG.account.read().isExpired, true);
        assert.deepEqual(laptop.open('golf').state.now, { moves: 1 });
    });

    test('losing the connection does not sign anyone out', async () => {
        const device = await createDevice();
        device.isOnline = false;
        const page = device.open('golf');
        await page.sync();
        assert.equal(page.JG.account.read().isExpired, undefined);
    });
});
