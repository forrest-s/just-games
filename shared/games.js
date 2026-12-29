// Every game on the site. The home page is built from this list.
// To add a game: create games/<id>/index.html and add an entry here.
//   category  groups games on the home page (add new ones to `categories`, where
//             `link` is the short name in the jump links)
//   ready     false marks the tile "Not playable yet"
//   art       cards shown on the tile, as [rank, suit]
//   dice      or dice shown on the tile, as numbers; other games can use `icon`, an emoji or short text
JG.categories = [
    { id: 'cards', name: 'Card games', link: 'Cards' },
    { id: 'dice', name: 'Dice games', link: 'Dice' },
    { id: 'board', name: 'Board games', link: 'Board' },
    { id: 'puzzles', name: 'Puzzles', link: 'Puzzles' }
];

JG.games = [
    {
        id: 'memory',
        name: 'Memory',
        description: 'Flip two cards at a time and find every pair. 1 to 4 players.',
        category: 'cards',
        ready: true,
        art: [['Q', 'hearts'], ['Q', 'spades']]
    },
    {
        id: 'solitaire',
        name: 'Solitaire',
        description: 'Build each suit from ace to king, drawing from the stock.',
        category: 'cards',
        ready: true,
        art: [['K', 'spades'], ['Q', 'diamonds'], ['J', 'clubs']]
    },
    {
        id: 'freecell',
        name: 'FreeCell',
        description: 'Every card is face up. Use four free cells to sort them all.',
        category: 'cards',
        ready: true,
        art: [['A', 'spades'], ['A', 'hearts'], ['A', 'clubs'], ['A', 'diamonds']]
    },
    {
        id: 'spider',
        name: 'Spider',
        description: 'Build eight runs from king to ace. Play with 1, 2 or 4 suits.',
        category: 'cards',
        ready: true,
        art: [['5', 'spades'], ['4', 'spades'], ['3', 'spades'], ['2', 'spades']]
    },
    {
        id: 'golf',
        name: 'Golf',
        description: 'Clear the columns by playing one rank up or down. Quick rounds.',
        category: 'cards',
        ready: true,
        art: [['7', 'hearts'], ['8', 'clubs'], ['9', 'diamonds']]
    },
    {
        id: 'war',
        name: 'War',
        description: 'Flip cards against the computer. The higher card takes both.',
        category: 'cards',
        ready: true,
        art: [['K', 'clubs'], ['A', 'diamonds']]
    },
    {
        id: 'blackjack',
        name: 'Blackjack',
        description: 'Beat the dealer to 21 with play chips. Double, split and all.',
        category: 'cards',
        ready: true,
        art: [['A', 'spades'], ['J', 'hearts']]
    },
    {
        id: 'ten-thousand',
        name: 'Ten Thousand',
        description: 'Keep rolling for points or bank them before you lose them. 1 to 4 players.',
        category: 'dice',
        ready: true,
        dice: [1, 5, 1]
    },
    {
        id: 'yacht',
        name: 'Yacht',
        description: 'Roll five dice up to three times and fill in your scorecard. 1 to 4 players.',
        category: 'dice',
        ready: true,
        dice: [4, 4, 4]
    },
    {
        id: 'pig',
        name: 'Pig',
        description: 'One die. Keep rolling for more, but a 1 loses the lot. 1 to 4 players.',
        category: 'dice',
        ready: true,
        dice: [1]
    },
    {
        id: 'shut-the-box',
        name: 'Shut the Box',
        description: 'Roll two dice and shut the tiles that add up to them. 1 to 4 players.',
        category: 'dice',
        ready: true,
        dice: [6, 3]
    },
    {
        id: 'ship-captain-crew',
        name: 'Ship, Captain, Crew',
        description: 'Find a 6, 5 and 4 in three rolls, then go for the biggest cargo. 1 to 4 players.',
        category: 'dice',
        ready: true,
        dice: [6, 5, 4]
    },
    {
        id: 'four-in-a-row',
        name: 'Four in a Row',
        description: 'Line up four discs before the computer does, or play a friend here or online.',
        category: 'board',
        ready: true,
        icon: '🔴🟡'
    },
    {
        id: 'checkers',
        name: 'Checkers',
        description: 'Jump the other side\'s pieces and get yours crowned. Play the computer, or a friend here or online.',
        category: 'board',
        ready: true,
        icon: '👑'
    },
    {
        id: 'sea-battle',
        name: 'Sea Battle',
        description: 'Hide your ships and find theirs first. Play the computer, or a friend online.',
        category: 'board',
        ready: true,
        icon: '🚢'
    },
    {
        id: 'sudoku',
        name: 'Sudoku',
        description: 'Fill the grid with 1 to 9, with no repeats. Easy, medium or hard.',
        category: 'puzzles',
        ready: true,
        icon: '🔢'
    },
    {
        id: 'minesweeper',
        name: 'Minesweeper',
        description: 'Clear the field without hitting a mine. Three board sizes.',
        category: 'puzzles',
        ready: true,
        icon: '💣'
    },
    {
        id: '2048',
        name: '2048',
        description: 'Slide and merge the tiles until you reach 2048.',
        category: 'puzzles',
        ready: true,
        icon: '2048'
    },
    {
        id: 'five-letters',
        name: 'Five Letters',
        description: 'Guess the hidden word in six tries. There is a daily word too.',
        category: 'puzzles',
        ready: true,
        icon: '🔤'
    },
    {
        id: 'word-search',
        name: 'Word Search',
        description: 'Find the hidden words in a grid of letters. Easy, medium or hard.',
        category: 'puzzles',
        ready: true,
        icon: '🔎'
    },
    {
        id: 'mahjong',
        name: 'Mahjong Solitaire',
        description: 'Take away matching tiles until the board is clear. Four layouts, and every deal can be won.',
        category: 'puzzles',
        ready: true,
        icon: '🀄'
    }
];

// index.html is spelled out so links also work when pages are opened as files.
JG.gameUrl = game => `${JG.root}games/${game.id}/index.html`;
