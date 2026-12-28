# Accounts plan: the Supabase stage

Players can sign in so their records, games in progress and settings follow them between devices. This stage uses Supabase. A later stage replaces it with our own backend, so everything here is chosen to make that move easy.

## Goals

- **Playing never needs an account.** Guests keep everything they have today.
- **The browser comes first.** Games save on the device and sync when they can, so a slow, paused or unreachable server never stops a game.
- **Nothing is counted twice**, however many devices or retries are involved.
- **The games don't know about Supabase.** They keep using `JG.storage` and `JG.records`.

Not in this stage: online play, public leaderboards, friends, email sign-in links.

## How it fits together

```
games  ->  JG.storage, JG.records  ->  localStorage
                                          |
                                    shared/sync.js       what to send, and how to combine it
                                          |
                                    shared/backend.js    the only file that mentions Supabase
                                          |
                                       Supabase
```

`shared/backend.js` offers a small set of functions: `signIn`, `signOut`, `currentPlayer`, `sendResults`, `getRecords`, `sendSaves`, `getSaves` and `deleteAccount`. Moving to our own backend means rewriting this one file.

The Supabase library is stored in the repo at a fixed version, not loaded from another site. There is still no build step, and an update can't change the site without a commit.

## Database

The tables, access rules and functions live in `supabase/migrations/` as SQL files.

| Table | One row for each | Holds |
|---|---|---|
| `players` | account | our own ID, and a link to the Supabase user |
| `results` | finished game | game, level, won or lost, time, moves, score |
| `record_imports` | device's earlier records | totals from before the player signed in |
| `saves` | saved item | a game in progress or a setting |

```sql
create table players (
    id uuid primary key default gen_random_uuid(),
    auth_user_id uuid not null unique references auth.users on delete cascade,
    created_at timestamptz not null default now()
);

create table results (
    id uuid primary key,                   -- made when the game starts, and kept in its save
    player_id uuid not null references players on delete cascade,
    game text not null,
    level text not null default 'all',
    won boolean,                           -- null for a draw, or a game without winners
    is_counted boolean not null,           -- false when only the best values matter
    stats jsonb not null default '{}',     -- time, moves, score and so on
    finished_at timestamptz not null,
    check (pg_column_size(stats) < 1000)
);
create index on results (player_id, game, level, finished_at);

create table record_imports (
    id uuid primary key,                   -- made once for each batch of guest records
    player_id uuid not null references players on delete cascade,
    records jsonb not null,
    imported_at timestamptz not null default now(),
    check (pg_column_size(records) < 50000)
);

create table saves (
    player_id uuid not null references players on delete cascade,
    key text not null,                     -- such as 'freecell.game' or 'appearance.theme'
    data jsonb,                            -- null once a game is finished
    revision integer not null default 1,   -- spots changes made on two devices
    played_at timestamptz not null,        -- when it was last played, from the device
    primary key (player_id, key),
    check (pg_column_size(data) < 500000)
);
```

**Why our own player ID?** Every other table points to `players.id`, not to Supabase's user table. When the backend changes, only the `auth_user_id` column has to change.

**Email addresses** stay in Supabase's own user table. We don't copy them into ours.

### Access rules

Row Level Security is on for all four tables. A signed-in player can read only rows with their own `player_id`, and a signed-out visitor can't read anything. All changes go through database functions, which use the signed-in player's own ID and apply the rules below, so the browser can't skip them. The publishable key that ships with the site is meant to be public, so these rules are what protect the data. The secret key never goes in the repo or the browser.

## Signing in

1. The player chooses **Sign in with Google** on a new Account page, linked from the header.
2. Google sends them back to the Account page, and the Supabase library finishes signing them in.
3. A database function finds their `players` row, or creates it the first time.
4. If this browser has guest data, the page asks: **Add the records and games on this device to your account?** Asking matters on shared computers.
5. The first sync runs.

**Guest and account data are kept apart.** Guest data stays under today's `justgames:` keys, and each account gets its own prefix, such as `justgames:<player id>:`.

- **Yes to the question:** guest records are imported, then cleared so they can't be added to a second account. Guest games and settings are copied only where the account has none.
- **No:** guest data is left alone and is there again after signing out.
- **A different account on the same browser** gets its own prefix, so it never sees the first one's data.

**Signing out** first sends anything still waiting, then removes only that account's data from the browser. If something can't be sent, it warns before removing it.

**Deleting an account** needs Supabase's secret key, so it runs in one small Edge Function that checks who is asking. Deleting the user removes their rows in every table.

Sign-in is hidden when the site is opened straight from a folder, because Google needs a real web address to return to.

## Syncing records

Adding up totals from several devices is where double counting creeps in. So the server doesn't store totals. **It stores each finished game, and works the totals out from those.**

- Each game gets a random ID **when it starts**, stored in its save. New Game and Restart make a new one.
- When the game ends, its result goes on a waiting list in `localStorage` under that ID.
- Sync sends the waiting list. If the same ID arrives twice, **the first result stands**. That covers a resend after a dropped connection, and one saved game being finished on two devices.
- The server treats a finish time in the future as the current time. Refusing it would leave a device with a fast clock unable to sync.
- A database function, `my_records()`, returns best values, wins and streaks.
- The site shows the server's records plus anything still waiting, so a new win appears at once.

**Records from before signing in** are only totals, so they can't be turned back into separate games. They're sent as one `record_imports` row. Its ID and a frozen copy of the records are saved in the browser first, so a retry sends exactly the same batch. They combine like this:

| Record | How it combines |
|---|---|
| Best time, moves and scores | The best of all of them |
| Played, won, guesses, and wins with unknown guesses | Added together |
| Current streak | Carries on from the latest import, then follows the results in order |
| Longest streak | The longest of all of them, including a streak that carries on from an import |

**2048 and Blackjack** update their best as you play instead of at the end. Each run gets one ID like any other game, but here a repeat **keeps the higher of each value**, so a late retry can't lower a best. A Blackjack run lasts until the chips run out.

**Clear All Records** has to clear the account too, and will say so.

## Syncing saved games and settings

Saves work differently, because only the latest one matters.

- Each save has a revision number. The browser sends the revision it started from, and the server accepts the change only if that is still the latest.
- If another device got there first, **the copy played most recently wins**, going by `played_at`. The other one is dropped. Times in the future count as now, as they do for results.
- The home page fetches all saves, so they're usually ready before a game is opened.
- If a newer save arrives after a game has opened, it replaces the one on screen only if the player hasn't moved yet.
- Browsers often cancel requests as a page closes. So a game also saves every 30 seconds while it's being played, and anything unsent goes out on the next page.
- Blackjack's chips and current hand are sent together. Otherwise a bet could be taken without its hand, or the other way round.

## Steps

Each step works on its own and can go live by itself.

| Step | What gets built | Done when |
|---|---|---|
| **1. Tests** | Automated tests for the records code, run by GitHub Actions on every push | A broken record rule turns the check red |
| **2. Database** | Tables, access rules and `my_records()`, running on your computer | Tests show one player can't read or change another's data |
| **3. Sign-in** | Account page, Google sign-in, sign out, delete account, privacy page | You can sign in on the live site and delete the account again |
| **4. Records** | Results list, sync, import of guest records | Two devices show the same totals, including after playing offline |
| **5. Saves and settings** | Revisions, conflicts, periodic saving | A game started on a phone can be finished on a computer |

### Your part

These need your own accounts, so they're yours to do. Exact instructions come with each step.

- **Step 2:** install Docker Desktop and the Supabase command line tool.
- **Step 3:** create the Supabase project, and a Google Cloud project with a sign-in client. Keep both passwords and the secret keys to yourself.
- **Step 3:** add `https://forrest-s.github.io/just-games/account.html` to Supabase's allowed redirect addresses, plus the `localhost` address used for testing.
- **Step 3:** read and approve the privacy page, since it's your promise to players.

**Step 3 starts with a small trial:** Google sign-in returning to a plain static page. Supabase's guides mostly show sites with a server, so this gets proved before anything is built on it.

## Testing

- **Records and combining:** Node's built-in test runner, with no extra packages. This covers resends, one game finished on two devices, imports, draws and streaks.
- **Access rules:** SQL tests run with `supabase test db`, acting as two different players and a signed-out visitor.
- **By hand:** two browsers, one of them offline, and a real phone.

## Risks

| Risk | What we do about it |
|---|---|
| Supabase pauses free projects after about a week without enough activity | The site keeps working from the browser and syncs once the project is resumed. A paid plan removes the limit |
| Players can fake their own results | Accepted for private records. Public leaderboards would need checks on the server first |
| Every project on `forrest-s.github.io` shares browser storage, including the sign-in | Only publish projects you trust there, or move to a custom domain |
| A device's clock is wrong, which changes the order of streaks | Accepted. Times in the future are treated as now |
| A sync bug damages someone's records | Finished results are never edited, and 2048 and Blackjack bests can only go up, so totals can always be worked out again |

## Moving to our own backend later

1. Build an API with the same functions as `backend.js`, on a PostgreSQL database using the same tables.
2. Copy the four tables across. Player IDs don't change, so records and saves stay linked.
3. Copy each player's Google ID from Supabase's identity table into a new `google_id` column, which replaces `auth_user_id`.
4. Turn the access rules into checks in the API, and test them with the same cases.
5. Switch `backend.js` over. Players sign in with Google once more, and the Google ID finds their old account.
6. Keep the Supabase project, switched to read-only, until the numbers match.

Online play starts after this move.

## Decisions to confirm

1. Google is the only way to sign in at first.
2. When two devices disagree about a saved game, the one played most recently wins without asking.
3. Signing out removes the account's data from that browser, but leaves guest data.
4. The site stays on `github.io` for this stage.
