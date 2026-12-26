// Card decks. To add one, copy an entry and change its values.
// --card-back accepts anything the CSS `background` property does, including url(...).
JG.appearance.register({
    id: 'deck',
    label: 'Card deck',
    preview: () => '<span class="deck-swatch"><i class="card-back"></i><i class="card-face">'
        + '<b data-suit="hearts">♥\uFE0E</b><b data-suit="spades">♠\uFE0E</b></i></span>',
    options: [
        {
            id: 'woven',
            name: 'Woven',
            vars: {
                '--card-back': weave('#F8B195', '#355C7D'),
                '--card-face': '#ffffff',
                '--card-edge': '#c9ced6',
                '--suit-hearts': '#c8242f',
                '--suit-diamonds': '#c8242f',
                '--suit-spades': '#1c2430',
                '--suit-clubs': '#1c2430'
            }
        },
        {
            id: 'pinstripe',
            name: 'Pinstripe',
            vars: {
                '--card-back': 'repeating-linear-gradient(45deg, #a11d33 0 5px, #f6e9ea 5px 8px)',
                '--card-face': '#ffffff',
                '--card-edge': '#cfc4c6',
                '--suit-hearts': '#a11d33',
                '--suit-diamonds': '#a11d33',
                '--suit-spades': '#23262e',
                '--suit-clubs': '#23262e'
            }
        },
        {
            id: 'four-colour',
            name: 'Four colour',
            vars: {
                '--card-back': 'radial-gradient(circle, #ffffff 22%, #0000 24%) 0 0 / 12px 12px, #1f6f8b',
                '--card-face': '#ffffff',
                '--card-edge': '#c2cdd2',
                '--suit-hearts': '#cc2433',
                '--suit-diamonds': '#1d5fd0',
                '--suit-spades': '#1c2430',
                '--suit-clubs': '#157a3c'
            }
        },
        {
            id: 'after-dark',
            name: 'After dark',
            vars: {
                '--card-back': 'conic-gradient(#ffc857 25%, #222a3a 0 50%, #ffc857 0 75%, #222a3a 0) 0 0 / 14px 14px',
                '--card-face': '#222a3a',
                '--card-edge': '#66738c',
                '--suit-hearts': '#ff8a8a',
                '--suit-diamonds': '#ff8a8a',
                '--suit-spades': '#f1f4fa',
                '--suit-clubs': '#f1f4fa'
            }
        }
    ]
});

// The woven pattern from the original memory game.
function weave(light, dark) {
    const bands = `${dark} 6% 14%, ${light} 16% 24%, ${dark} 26% 34%, ${light} 36% 44%, `
        + `${dark} 46% 54%, ${light} 56% 64%, ${dark} 66% 74%, ${light} 76% 84%, ${dark} 86% 94%`;
    return `radial-gradient(100% 100% at 100% 0, ${light} 4%, ${bands}, #0008 96%, #0000) 0 0 / 32px 32px, `
        + `radial-gradient(100% 100% at 0 100%, #0000, #0008 4%, ${bands}, ${light} 96%) 0 0 / 32px 32px, ${light}`;
}
