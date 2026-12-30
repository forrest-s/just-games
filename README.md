# Just Games

[![Tests](https://github.com/forrest-s/just-games/actions/workflows/tests.yml/badge.svg)](https://github.com/forrest-s/just-games/actions/workflows/tests.yml)

Card, dice, board and puzzle games that run in your browser. There are no ads and no sign-up is needed. You can also invite a friend to play Four in a Row, Checkers or Sea Battle online. If you do sign in, your games and records follow you between devices, and you can play the daily word and join the leaderboards.

**[Play it here](https://forrest-s.github.io/just-games/)**

![The home page, and both sides of an online Sea Battle game, on a computer and a phone](.github/images/screenshot.png)

## How it's built

| Part | Built with |
|---|---|
| Site | HTML, CSS and JavaScript, with no framework, libraries or build step |
| API | Node, TypeScript and Express, with WebSockets for online play |
| Database | PostgreSQL, with hand-written SQL |
| Sign-in | Google, through OpenID Connect |
| Hosting | GitHub Pages for the site, a Linux server for the API, and Neon for the database |
| Tests | Node's test runner, on every push with GitHub Actions |

```mermaid
flowchart LR
    B["Browser<br/>games and saves"] -- loads the site --> P["GitHub Pages"]
    B -- "syncs, if signed in<br/>online moves" --> C["Caddy<br/>HTTPS"]
    subgraph VM["Linux server"]
        C --> A["API<br/>Node and Express"]
    end
    A --> N[("PostgreSQL<br/>on Neon")]
    A -- signing in --> G["Google"]
```

### Decisions worth explaining

- **The browser comes first.** Games save on the device and sync in the background, so they never wait for the server and still work when it's down.
- **Nothing is counted twice.** Each game gets a random ID when it starts. The server stores finished games, not totals, and works records and streaks out from them in [SQL](server/migrations/001_accounts.sql). A result sent again after a lost connection changes nothing.
- **Devices don't overwrite each other.** Every save has a revision number, and a change based on an old one is turned down. The copy played most recently wins, but a game being played asks first.
- **The server runs online games.** The browser only asks to make a move. The server locks the game, checks the move and saves it before telling both players. It always sends the whole game, so a browser that lost its connection only has to ask again. A move sent twice is only played once. In Sea Battle, it never sends one player where the other's ships are.
- **One copy of the rules.** The browser and the server run the same file for Checkers and Sea Battle, so they can't disagree. Four in a Row and Five Letters have a copy on each side, and tests check that they match.
- **Leaderboards only use what the server saw.** Scores worked out in a browser can be faked, so those stay as private records. The server runs online games and marks the daily word, and doesn't send the word until your game is over. Places are worked out in SQL when asked for, never stored. Only 3 wins a month against the same person count, so friends can't trade them.
- **No passwords to protect.** Signing in uses Google, with PKCE between the site and the API and between the API and Google. The database only holds hashes of session tokens.
- **Backups are only useful if they restore.** The server backs up the database every day, away from where it's hosted. [One command](server/deploy/backups.sh) restores the newest into a temporary database and compares it with the live one, and the tests do the same on every push. [Another check](.github/workflows/watch.yml) runs every hour and emails me if the API is down or a backup is late.
- **One account can't use up the server.** There are limits on what each account can store and send, and saves are compressed in the browser, which makes them about 40 times smaller.
- **Offline is only a fallback.** With a connection, pages always come from the site, so nobody is stuck on an old version. [The offline copy](sw.js) is replaced all at once, so old and new files don't mix.
- **No framework.** Each page only needs a few scripts, and the site opens straight from a folder. The cost is writing things a framework would provide, such as redrawing the board.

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
| Four in a Row | 1 or 2 | Line up four discs, against a computer with three levels or a friend, on the same screen or online |
| Checkers | 1 or 2 | Jump the other side's pieces and get yours crowned, against a computer with three levels or a friend, on the same screen or online |
| Sea Battle | 1 or 2 | Hide your ships and find theirs first, against a computer with three levels or a friend online |

### Puzzles

| Game | About |
|---|---|
| Sudoku | Easy, Medium and Hard, always with exactly one solution |
| Minesweeper | Beginner, Intermediate and Expert, and the first click is always safe |
| 2048 | Slide and merge the tiles until you reach 2048 |
| Five Letters | Guess the hidden word in six tries, with random words or one a day that is the same for everyone |
| Word Search | Find every hidden word, with Easy, Medium and Hard grids on 12 themes |
| Mahjong Solitaire | Take away matching tiles until the board is clear, with four layouts and only deals that can be won |

New to a game? Look for "How to play" below the board.

Every game saves itself when you leave, so you can switch to another and pick it up again later. Without an account, saves stay in the browser you played in.

The **Records** page keeps your best scores and times, and how many games you've won. The **Leaderboards** page ranks online games and the daily word. You only appear there if you choose to.

## Install it

The site can be installed as an app, with no app store:

- **iPhone or iPad:** in Safari, tap **Share**, then **Add to Home Screen**.
- **Android:** in Chrome, open the menu and tap **Install app** or **Add to Home screen**.
- **Computer:** in Chrome or Edge, use the install button in the address bar.

Every game also works offline once you've opened the site. Signing in, online games, the daily word and leaderboards need a connection.

## Make it yours

The **Appearance** menu at the top of every page changes the theme, card deck and dice, even in the middle of a game. Your choices are saved too.

## Run it locally

The site is plain HTML, CSS and JavaScript, with no build step or libraries. Download or clone it, then open `index.html` in a browser.

To run it from a local server instead, which is closer to how it works online:

```sh
python -m http.server 8000
```

Then go to <http://localhost:8000>.

### Accounts on your own computer

A copy of the site on your own computer can't use the live accounts, but it can use its own. You need [Node 24](https://nodejs.org) and [Docker](https://www.docker.com), but no Google account, because a stand-in takes its place:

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

## How it's organized

```
index.html, home.js, home.css   the home page
records.*                       the Records page
leaderboards.*                  the Leaderboards page
account.*, privacy.html         signing in, and what an account stores
sw.js                           keeps a copy of the site for playing offline
manifest.webmanifest, icons/    the name and icons for installing it as an app
games/<id>/                     one folder for each game
shared/
  games.js                      the list of games, which the home page is built from
  core.js                       the global JG object, and everything saved in the browser
  themes.js                     site themes
  appearance.js, header.js      the Appearance menu and site header
  base.css                      styles used on every page
  backend.js                    every request to the API
  online.js                     the live connection for online games
  online-page.js, online.css    inviting, joining and rematches, for every online game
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

## Tests

```sh
node --test "tests/*.test.js"   # the site
cd server
npm run check                   # types
npm test                        # the API, which needs `npm run db` first
```

The API's tests use a real database. They also run the site's own code as several devices sharing one account, and as two people playing online, including when connections drop. GitHub Actions runs everything on every push.

## Adding to it

**A theme, deck or dice style:** copy an entry in [`shared/themes.js`](shared/themes.js), [`shared/cards/decks.js`](shared/cards/decks.js) or [`shared/dice/styles.js`](shared/dice/styles.js) and change its values. It shows up in the Appearance menu by itself.

**A game:**

1. Create `games/<id>/index.html`. The easiest way is to copy a similar game's page.
2. Add an entry to [`shared/games.js`](shared/games.js) to put it on the home page.
3. To keep records, add it to [`shared/records.js`](shared/records.js). Call `JG.records.start()` when a game starts and `JG.records.add()` when it ends.
4. To save it, use `JG.storage.keepGame()` from [`shared/core.js`](shared/core.js). It then syncs by itself.
5. If it has more pages than `index.html`, add them to the list in [`sw.js`](sw.js) so they open offline. The tests check this.

Much of the work may already be done:

| Kind of game | Start from | Short example |
|---|---|---|
| Solitaire-style card game | [`shared/cards/table.js`](shared/cards/table.js) handles dragging, clicking, undo and winning | [Golf](games/golf/script.js) |
| Turn-based dice game | [`shared/dice/game.js`](shared/dice/game.js) handles players, turns, scores and the computer's pauses | [Pig](games/pig/script.js) |
| Online board game | [`shared/online-page.js`](shared/online-page.js) handles everything but the board, and [`server/src/boards.ts`](server/src/boards.ts) has the server's side | [Checkers](games/checkers/online.js) |
| Grid puzzle | [`shared/puzzle.js`](shared/puzzle.js) has arrow key movement and the difficulty menu's check | [Minesweeper](games/minesweeper/script.js) |

The comments at the top of each shared file explain its options.

## Plans

- More online games
- More games
