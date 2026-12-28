// Dice styles. To add one, copy an entry and change its values.
// --die-face accepts anything the CSS `background` property does, including url(...).
JG.appearance.register({
    id: 'dice',
    label: 'Dice',
    preview: () => '<span class="dice-swatch"><span class="die"><i></i><i></i><i></i><i></i><i class="pip"></i></span>'
        + '<span class="die"><i class="pip"></i><i></i><i class="pip"></i><i></i><i class="pip"></i><i></i>'
        + '<i class="pip"></i><i></i><i class="pip"></i></span></span>',
    options: [
        {
            id: 'classic',
            name: 'Classic',
            vars: { '--die-face': '#ffffff', '--die-pip': '#1c2430', '--die-edge': '#b9c1cc' }
        },
        {
            id: 'casino',
            name: 'Casino',
            vars: {
                '--die-face': 'linear-gradient(135deg, #d8263a, #a30f24)',
                '--die-pip': '#ffffff',
                '--die-edge': '#7d0a1a'
            }
        },
        {
            id: 'brass',
            name: 'Brass',
            vars: { '--die-face': '#222a3a', '--die-pip': '#ffc857', '--die-edge': '#66738c' }
        },
        {
            id: 'lagoon',
            name: 'Lagoon',
            vars: {
                '--die-face': 'linear-gradient(135deg, #1f8a94, #14606f)',
                '--die-pip': '#eafcff',
                '--die-edge': '#0d4450'
            }
        },
        {
            id: 'ivory',
            name: 'Ivory',
            vars: {
                '--die-face': '#f6ead0',
                '--die-pip': '#5a3a1e',
                '--die-edge': '#cdb88c'
            }
        },
        {
            id: 'jade',
            name: 'Jade',
            vars: {
                '--die-face': 'linear-gradient(135deg, #1f8258, #11573a)',
                '--die-pip': '#f1fff7',
                '--die-edge': '#0a3d27'
            }
        },
        {
            id: 'amethyst',
            name: 'Amethyst',
            vars: {
                '--die-face': 'linear-gradient(135deg, #7c3fb5, #532282)',
                '--die-pip': '#f7ecff',
                '--die-edge': '#3b1562'
            }
        },
        {
            id: 'bubblegum',
            name: 'Bubblegum',
            vars: {
                '--die-face': '#ffb3cf',
                '--die-pip': '#7a1240',
                '--die-edge': '#e07fa6'
            }
        },
        {
            id: 'neon',
            name: 'Neon',
            vars: {
                '--die-face': '#0d0f16',
                '--die-pip': '#5ee0f0',
                '--die-edge': '#5ee0f0'
            }
        }
    ]
});
