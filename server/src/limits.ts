// Limits that stop one person using up the server.
import { ipKeyGenerator } from 'express-rate-limit';

export type Limits = typeof LIMITS;

// Wrong tokens are limited more tightly than other requests, since each one has to be looked up,
// which keeps the database awake. Daily bytes are what each account may send and fetch, because
// both hosts only allow so much. An hour of playing takes about 1 MB.
export const LIMITS = {
    // for each internet address
    requestsPerMinute: 200,
    wrongTokens: 30, // in 15 minutes
    gamesPerHour: 20, // new online games
    connections: 10, // to online games, at once
    connectionsPerMinute: 60,
    // for each account
    dailyBytes: 20_000_000,
    // for the whole server
    allConnections: 200
};

export type Tally = ReturnType<typeof createTally>;

// Adds up something for each address or account, starting again every `period` ms.
export function createTally(period: number) {
    const totals = new Map<string, number>();
    let startedAt = Date.now();
    return {
        get(name: string): number {
            if (Date.now() - startedAt >= period) {
                totals.clear();
                startedAt = Date.now();
            }
            return totals.get(name) ?? 0;
        },
        add(name: string, amount: number) { totals.set(name, (totals.get(name) ?? 0) + amount); }
    };
}

// The name to count an internet address under.
export const addressKey = (address = '') => ipKeyGenerator(address);
