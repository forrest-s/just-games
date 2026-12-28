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
        },
        {
            id: 'harlequin',
            name: 'Harlequin',
            vars: {
                '--card-back': 'conic-gradient(from 45deg, #2d4a8a 25%, #9dbbee 0 50%, #2d4a8a 0 75%, #9dbbee 0) 0 0 / 16px 16px',
                '--card-face': '#ffffff',
                '--card-edge': '#c3cbdb',
                '--suit-hearts': '#c8242f',
                '--suit-diamonds': '#c8242f',
                '--suit-spades': '#1b2747',
                '--suit-clubs': '#1b2747'
            }
        },
        {
            id: 'sunburst',
            name: 'Sunburst',
            vars: {
                '--card-back': 'repeating-conic-gradient(#d9480f 0 15deg, #ffd8a8 0 30deg)',
                '--card-face': '#fffdf8',
                '--card-edge': '#dccdb8',
                '--suit-hearts': '#c92a1a',
                '--suit-diamonds': '#c92a1a',
                '--suit-spades': '#2e2620',
                '--suit-clubs': '#2e2620'
            }
        },
        {
            id: 'gingham',
            name: 'Gingham',
            vars: {
                '--card-back': 'linear-gradient(90deg, #d6336c88 50%, #0000 0) 0 0 / 12px 12px, linear-gradient(#d6336c88 50%, #0000 0) 0 0 / 12px 12px, #fff0f5',
                '--card-face': '#ffffff',
                '--card-edge': '#dfc3ce',
                '--suit-hearts': '#c2255c',
                '--suit-diamonds': '#c2255c',
                '--suit-spades': '#3a2430',
                '--suit-clubs': '#3a2430'
            }
        },
        {
            id: 'parchment',
            name: 'Parchment',
            vars: {
                '--card-back': 'repeating-radial-gradient(circle, #7a4a2b 0 4px, #e3c79a 4px 8px)',
                '--card-face': '#f7ecd2',
                '--card-edge': '#c9b48a',
                '--suit-hearts': '#a32a1e',
                '--suit-diamonds': '#a32a1e',
                '--suit-spades': '#33261a',
                '--suit-clubs': '#33261a'
            }
        },
        {
            id: 'neon',
            name: 'Neon',
            vars: {
                '--card-back': 'linear-gradient(#5ee0f0 1px, #0000 0) 0 0 / 9px 9px, linear-gradient(90deg, #ff5c9a 1px, #0000 0) 0 0 / 9px 9px, #0d0f16',
                '--card-face': '#0d0f16',
                '--card-edge': '#5a6480',
                '--suit-hearts': '#ff6f9c',
                '--suit-diamonds': '#ffb347',
                '--suit-spades': '#8ed8ff',
                '--suit-clubs': '#6ff2a0'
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
