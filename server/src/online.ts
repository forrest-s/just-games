// Live online games. Browsers create and join a game with ordinary requests, then keep a
// WebSocket open, so each move reaches the other player as it happens.
//
// The browser sends { type: 'hello', token } first, then 'move', 'setup', 'give-up' or 'rematch', and
// 'look' now and then to show it's still there. The answer is always the whole game, which is
// small, so a browser that missed something is right again after the next message.
import type { IncomingMessage, Server } from 'node:http';
import type { Duplex } from 'node:stream';
import express, { Router } from 'express';
import type { Pool } from 'pg';
import { type WebSocket, WebSocketServer } from 'ws';
import { z } from 'zod';
import { findPlayer } from './auth.ts';
import { boardGames } from './boards.ts';
import type { Config } from './config.ts';
import { describe, HttpError } from './errors.ts';
import type { Seat } from './four-in-a-row.ts';
import { addressKey, createTally, type Limits, type Tally } from './limits.ts';
import { act, createGame, deleteOldGames, findGame, findInvite, findSeat, type Game, joinGame, rulesOf } from './online-games.ts';

const QUIET = 90_000; // ms without a message before a connection counts as lost. Browsers send one every 25 seconds, or every minute from a hidden tab
const HELLO = 10_000; // ms to say which game it's for
const MESSAGES = 60; // from one connection in a minute
const DAY = 24 * 60 * 60_000;

// Why a connection was closed, for the browser. It tries again after any other code.
const GONE = 4004;

const secret = z.string().min(1).max(100);
const round = z.number().int().min(1);
const message = z.discriminatedUnion('type', [
    z.object({ type: z.literal('hello'), token: secret }),
    z.object({ type: z.literal('look') }),
    z.object({
        type: z.literal('move'), round, number: z.number().int().min(0).max(500),
        move: z.union([z.number(), z.array(z.number()).max(20)]) // checked by the game's own rules
    }),
    z.object({ type: z.literal('setup'), round, setup: z.unknown() }),
    z.object({ type: z.literal('give-up'), round }),
    z.object({ type: z.literal('rematch'), round })
]);

const newGame = z.object({ game: z.enum(Object.keys(boardGames)).default('four-in-a-row') }).default({ game: 'four-in-a-row' });

type Client = { socket: WebSocket; seat: Seat; token: string };
type Room = { game: Game; clients: Set<Client> }; // a game that someone has open

// Calls onFinish() when a game ends, as the leaderboards have changed.
export function createOnline(config: Config, pool: Pool, limits: Limits, wrongTokens: Tally, onFinish: () => void) {
    const rooms = new Map<string, Room>();

    // ---- Creating and joining ----

    const router = Router();
    const created = createTally(60 * 60_000);
    router.use(express.json({ limit: '1kb' }));

    router.post('/games', async (request, response) => {
        const address = addressKey(request.ip);
        if (created.get(address) >= limits.gamesPerHour) throw new HttpError(429, 'Too many new games');
        const { game } = newGame.parse(request.body);
        const player = await findPlayer(pool, request);
        created.add(address, 1);
        await deleteOldGames(pool); // a good moment, as the database is awake
        response.status(201).json(await createGame(pool, game, player?.id ?? null));
    });

    router.get('/games/:code', async (request, response) => {
        response.json(await findInvite(pool, secret.parse(request.params.code)));
    });

    router.post('/games/:code/join', async (request, response) => {
        const player = await findPlayer(pool, request);
        const { token, id } = await joinGame(pool, secret.parse(request.params.code), player?.id ?? null);
        response.status(201).json({ token });
        if (rooms.has(id)) show(await findGame(pool, id)); // the first player is waiting
    });

    // ---- Telling the players ----

    const send = (socket: WebSocket, data: object) => {
        if (socket.readyState === socket.OPEN) socket.send(JSON.stringify(data));
    };

    // Leaves out the IDs and what each player set up, which are nobody else's business. A game
    // with something to hide adds what this player may see.
    function gameFor({ game, clients }: Room, seat: Seat) {
        const { id: _id, roundId: _roundId, players: _players, version: _version, setups: _setups, ...rest } = game;
        const isHere = (seat: Seat) => [...clients].some(client => client.seat === seat);
        return { type: 'game', game: { ...rest, ...rulesOf(game).view?.(game, seat, game.winner !== null), seat, isHere: [isHere(1), isHere(2)] } };
    }

    function tellAll(room: Room) {
        for (const { socket, seat } of room.clients) send(socket, gameFor(room, seat));
    }

    // Shows a game to everyone who has it open. Two changes can finish reading in the wrong
    // order, so an older copy never replaces a newer one.
    function show(game: Game) {
        const room = rooms.get(game.id);
        if (!room) return;
        if (game.version >= room.game.version) room.game = game;
        tellAll(room);
    }

    // ---- Connections ----

    const sockets = new WebSocketServer({ noServer: true, maxPayload: 1024 });
    const siteOrigin = new URL(config.SITE_URL).origin;
    const open = new Map<string, number>(); // connections, by address
    const opened = createTally(60_000);

    function refuse(socket: Duplex, status: string) {
        socket.end(`HTTP/1.1 ${status}\r\nConnection: close\r\nContent-Length: 0\r\n\r\n`);
    }

    function upgrade(request: IncomingMessage, socket: Duplex, head: Buffer) {
        socket.on('error', () => socket.destroy());
        if (request.url !== '/online') return refuse(socket, '404 Not Found');
        // Browsers always say which site a page is from, and other sites can't use this.
        if (request.headers.origin !== siteOrigin) return refuse(socket, '403 Forbidden');
        // The last address is the one Caddy added. Anything before it could be made up.
        const forwarded = request.headers['x-forwarded-for']?.toString().split(',').at(-1)?.trim();
        const address = addressKey(forwarded || request.socket.remoteAddress);
        const recent = opened.get(address);
        opened.add(address, 1);
        if (recent >= limits.connectionsPerMinute
            || wrongTokens.get(address) >= limits.wrongTokens
            || (open.get(address) ?? 0) >= limits.connections
            || sockets.clients.size >= limits.allConnections) return refuse(socket, '429 Too Many Requests');
        sockets.handleUpgrade(request, socket, head, connection => connect(connection, address));
    }

    function connect(socket: WebSocket, address: string) {
        open.set(address, (open.get(address) ?? 0) + 1);
        let client: Client | null = null;
        let room: Room | null = null;
        const messages = createTally(60_000);
        let timer: NodeJS.Timeout;
        function waitForMore() {
            clearTimeout(timer);
            timer = setTimeout(() => socket.terminate(), client ? QUIET : HELLO);
        }
        waitForMore();

        async function answer(data: string) {
            const request = message.parse(JSON.parse(data));
            if (request.type === 'hello') {
                if (client) return;
                const { game, seat } = await findSeat(pool, request.token);
                if (client || socket.readyState !== socket.OPEN) return; // it left while we were looking
                client = { socket, seat, token: request.token };
                room = rooms.get(game.id) ?? { game, clients: new Set() };
                rooms.set(game.id, room);
                room.clients.add(client);
                waitForMore();
                return show(game);
            }
            if (!client || !room) throw new HttpError(400, 'Say hello first');
            if (request.type === 'look') return send(socket, gameFor(room, client.seat));
            const before = room.game.version;
            const game = await act(pool, client.token, request);
            if (game.winner !== null) onFinish();
            if (game.version > before) show(game);
            else send(socket, gameFor(room, client.seat)); // nothing changed, so only they need to know
        }

        socket.on('message', async (data, isBinary) => {
            const recent = messages.get('all');
            messages.add('all', 1);
            if (isBinary || recent >= MESSAGES) return socket.terminate();
            waitForMore();
            try {
                await answer(data.toString());
            } catch (error) {
                const { status, message } = error instanceof SyntaxError ? new HttpError(400, 'Bad request') : describe(error);
                if (status >= 500) console.error(error);
                if (status === 410) {
                    wrongTokens.add(address, 1);
                    return socket.close(GONE);
                }
                send(socket, { type: 'error', message });
                if (client && room) send(socket, gameFor(room, client.seat));
            }
        });

        socket.on('error', () => socket.terminate());
        socket.on('close', () => {
            clearTimeout(timer);
            const left = (open.get(address) ?? 1) - 1;
            if (left > 0) open.set(address, left);
            else open.delete(address);
            if (!client || !room) return;
            room.clients.delete(client);
            if (room.clients.size === 0) rooms.delete(room.game.id);
            else tellAll(room);
        });
    }

    // ---- Starting and stopping ----

    const clean = () => {
        deleteOldGames(pool).catch(error => console.error('Old games were not deleted:', error.message));
    };
    const cleaning = setInterval(clean, DAY);
    cleaning.unref();

    return {
        router,
        listen(server: Server) {
            server.on('upgrade', upgrade);
            clean();
        },
        // Browsers reconnect by themselves, so this only interrupts a game for a moment.
        stop() {
            clearInterval(cleaning);
            for (const socket of sockets.clients) socket.terminate();
        }
    };
}
