// Builds the home page from the list in shared/games.js.
(() => {
    const main = document.getElementById('games');
    const jumpLinks = document.getElementById('jump-links');

    for (const category of JG.categories) {
        const games = JG.games.filter(game => game.category === category.id);
        if (games.length === 0) continue;

        const section = document.createElement('section');
        section.id = category.id;
        section.className = 'game-category';
        const heading = document.createElement('h1');
        heading.textContent = category.name;
        const list = document.createElement('ul');
        list.className = 'game-list';
        list.append(...games.map(createTile));
        section.append(heading, list);
        main.append(section);

        const link = document.createElement('a');
        link.href = `#${category.id}`;
        link.textContent = category.link;
        jumpLinks.append(link);
    }

    function createTile(game) {
        const item = document.createElement('li');
        const link = document.createElement('a');
        link.className = 'game-tile';
        link.href = JG.gameUrl(game);

        const art = document.createElement('div');
        art.className = 'game-art';
        art.setAttribute('aria-hidden', 'true');
        if (game.art) {
            art.append(...game.art.map(([rank, suit]) =>
                JG.cards.createElement({ rank, suit }, { faceUp: true })));
        } else if (game.dice) {
            art.append(...game.dice.map(value => JG.dice.createElement(value)));
        } else {
            art.textContent = game.icon ?? '';
        }

        const info = document.createElement('div');
        info.className = 'game-info';
        const name = document.createElement('h2');
        name.textContent = game.name;
        const description = document.createElement('p');
        description.textContent = game.description;
        info.append(name, description);
        if (!game.ready) {
            const status = document.createElement('p');
            status.className = 'game-status';
            status.textContent = 'Not playable yet';
            info.append(status);
        }

        link.append(art, info);
        item.append(link);
        return item;
    }
})();
