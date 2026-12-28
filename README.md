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

The site is plain HTML, CSS and JavaScript, with no build step. The one library, used only for signing in, is included. Download or clone it, then open `index.html` in a browser.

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
  backend.js                    accounts, and the only file that knows about Supabase
  vendor/                       the Supabase browser library, version 2.121.0
  records.js                    best scores, times and wins for every game
  timer.js                      the clock for games that record a time
  puzzle.js                     grid helpers for puzzles
  cards/                        cards, decks, and the table used by solitaire-style games
  dice/                         dice, dice styles, and turns and scores for dice games
tests/                          automated tests
supabase/                       the database for accounts, and its tests
```

The scripts are ordinary `<script>` files rather than modules, so the site also works when opened straight from a folder.

## Tests

The records code has automated tests. With [Node](https://nodejs.org) installed, run:

```sh
node --test
```

Signing in is hidden until the site is connected to a Supabase project, as described in [Setting up accounts](docs/accounts-setup.md). The database can be run and tested on your own computer. With [Docker](https://www.docker.com) running:

```sh
npx supabase@3.8.0 db start
npx supabase@3.8.0 test db
npx supabase@3.8.0 stop
```

GitHub Actions runs both sets of tests on every push.

## Adding to it

**A theme, deck or dice style:** copy an entry in [`shared/themes.js`](shared/themes.js), [`shared/cards/decks.js`](shared/cards/decks.js) or [`shared/dice/styles.js`](shared/dice/styles.js) and change its values. It shows up in the Appearance menu by itself.

**A game:**

1. Create `games/<id>/index.html`. The easiest way is to copy a similar game's page.
2. Add an entry to [`shared/games.js`](shared/games.js) to put it on the home page.
3. To keep records, add it to [`shared/records.js`](shared/records.js) and call `JG.records.add()` when a game ends.

Much of the work may already be done:

| Kind of game | Start from | Short example |
|---|---|---|
| Solitaire-style card game | [`shared/cards/table.js`](shared/cards/table.js) handles dragging, clicking, undo and winning | [Golf](games/golf/script.js) |
| Turn-based dice game | [`shared/dice/game.js`](shared/dice/game.js) handles players, turns, scores and the computer's pauses | [Pig](games/pig/script.js) |
| Grid puzzle | [`shared/puzzle.js`](shared/puzzle.js) has arrow key movement and the difficulty menu's check | [Minesweeper](games/minesweeper/script.js) |

The comments at the top of each shared file explain its options.

## Plans

- More games
- Accounts, so games and records follow you between devices
- Online play
