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
        }
    ]
});
