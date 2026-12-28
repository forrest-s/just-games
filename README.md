# Just Games

Free card, dice, board and puzzle games that run in your browser. There's nothing to install, no ads and no sign-up needed.

**[Play it here](https://forrest-s.github.io/just-games/)**

## Games

### Card games

| Game | Players | About |
|---|---|---|
| Memory | 1 to 4 | Flip two cards at a time and find every pair |
| Solitaire | 1 | The classic, drawing one card or three |
| FreeCell | 1 | Every card is face up, with four free cells to help sort them |
| Spider | 1 | Build eight runs from king to ace, with 1, 2 or 4 suits |
| Golf | 1 | Clear the columns by playing one rank up or down |
| War | 1, against the computer | Flip cards, and the higher one takes both |
| Blackjack | 1, against the dealer | Get closer to 21 than the dealer, using play chips |

### Dice games

You can play all of these against the computer, or with 2 to 4 people sharing a screen. Yacht and Shut the Box can also be played alone.

| Game | About |
|---|---|
| Ten Thousand | Keep rolling for points, or bank them before you lose them |
| Yacht | Roll five dice up to three times and fill in your scorecard |
| Pig | Keep rolling one die for more, but a 1 loses the lot |
| Shut the Box | Shut the tiles that add up to your roll |
| Ship, Captain, Crew | Find a 6, 5 and 4, then go for the biggest cargo |

### Board games

| Game | Players | About |
|---|---|---|
| Four in a Row | 1 or 2 | Line up four discs, against a friend or a computer with three levels |

### Puzzles

| Game | About |
|---|---|
| Sudoku | Easy, Medium and Hard, always with exactly one solution |
| Minesweeper | Beginner, Intermediate and Expert, and the first click is always safe |
| 2048 | Slide and merge the tiles until you reach 2048 |
| Five Letters | Guess the hidden word in six tries |

New to a game? Look for "How to play" below the board.

Every game saves itself when you leave, so you can switch to another and pick it up again later. Saves stay in the browser you played in.

The **Records** page keeps your best scores and times, and how many games you've won.

## Make it yours

The **Appearance** menu at the top of every page changes the theme, card deck and dice, even in the middle of a game. Your choices are saved in your browser.

## Run it locally

The site is plain HTML, CSS and JavaScript, with no build step or libraries. Download or clone it, then open `index.html` in a browser.

To run it from a local server instead, which is closer to how it works online:

```sh
python -m http.server 8000
```

Then go to <http://localhost:8000>.

## How it's organized

```
index.html, home.js, home.css   the home page
records.*                       the Records page
account.*, privacy.html         signing in, and what an account stores
games/<id>/                     one folder for each game
shared/
  games.js                      the list of games, which the home page is built from
  core.js                       the global JG object, and everything saved in the browser
  themes.js                     site themes
  appearance.js, header.js      the Appearance menu and site header
  base.css                      styles used on every page
  backend.js                    the only file that calls the API
  sync.js                       keeps records and games the same on every device
  records.js                    best scores, times and wins for every game
  timer.js                      the clock for games that record a time
  puzzle.js                     grid helpers for puzzles
  cards/                        cards, decks, and the table used by solitaire-style games
  dice/                         dice, dice styles, and turns and scores for dice games
tests/                          tests for the site
server/                         the API and database for accounts, and their tests
```

The scripts are ordinary `<script>` files rather than modules, so the site also works when opened straight from a folder.

## Accounts

Signing in is optional, and keeps records, games in progress and settings the same on every device. It isn't switched on for the live site yet.

The site works from the browser's storage first and syncs in the background, so games never wait for the server. The API in `server/` is Node, TypeScript and Express, with PostgreSQL.

- **Nothing is counted twice.** Each game gets a random ID when it starts. The server stores finished games, not totals, and works records and streaks out from them in [SQL](server/migrations/001_accounts.sql).
- **Devices don't overwrite each other.** Every save has a revision number, and a change based on an old one is turned down. The copy played most recently wins, and a game being played asks first.
- **Signing in** uses Google, with PKCE between the site and the API and between the API and Google. Only hashes of session tokens are stored.

To try it on your own computer you need [Node 24](https://nodejs.org) and [Docker](https://www.docker.com), but no Google account, because a stand-in takes its place:

```sh
cd server
npm install
npm run db      # starts PostgreSQL
npm run local   # starts the API
```

Then run the site from the main folder in another terminal, and open <http://localhost:8000/account.html>:

```sh
python -m http.server 8000
```

### Running it on a server

[`server/deploy`](server/deploy) has what's needed to run the API on an Ubuntu server behind [Caddy](https://caddyserver.com), with the database on [Neon](https://neon.com). `update.sh` does the first install and every update:

```sh
sudo git clone https://github.com/forrest-s/just-games.git /opt/just-games
sudo bash /opt/just-games/server/deploy/update.sh
```

## Tests

```sh
node --test "tests/*.test.js"   # the site
cd server
npm run check                   # types
npm test                        # the API, which needs `npm run db` first
```

The API's tests use a real database. They also run the site's own syncing code as several devices sharing one account, including when connections drop. GitHub Actions runs everything on every push.

## Adding to it

**A theme, deck or dice style:** copy an entry in [`shared/themes.js`](shared/themes.js), [`shared/cards/decks.js`](shared/cards/decks.js) or [`shared/dice/styles.js`](shared/dice/styles.js) and change its values. It shows up in the Appearance menu by itself.

**A game:**

1. Create `games/<id>/index.html`. The easiest way is to copy a similar game's page.
2. Add an entry to [`shared/games.js`](shared/games.js) to put it on the home page.
3. To keep records, add it to [`shared/records.js`](shared/records.js). Call `JG.records.start()` when a game starts and `JG.records.add()` when it ends.
4. To save it, use `JG.storage.keepGame()` from [`shared/core.js`](shared/core.js). It then syncs by itself.

Much of the work may already be done:

| Kind of game | Start from | Short example |
|---|---|---|
| Solitaire-style card game | [`shared/cards/table.js`](shared/cards/table.js) handles dragging, clicking, undo and winning | [Golf](games/golf/script.js) |
| Turn-based dice game | [`shared/dice/game.js`](shared/dice/game.js) handles players, turns, scores and the computer's pauses | [Pig](games/pig/script.js) |
| Grid puzzle | [`shared/puzzle.js`](shared/puzzle.js) has arrow key movement and the difficulty menu's check | [Minesweeper](games/minesweeper/script.js) |

The comments at the top of each shared file explain its options.

## Plans

- More games
- Accounts on the live site
- Online play
