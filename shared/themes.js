// Site themes. To add one, copy an entry and change its values.
// Every theme must define the same variables.
JG.appearance.register({
    id: 'theme',
    label: 'Theme',
    preview: () => '<span class="theme-swatch"><i></i><i></i></span>',
    options: [
        {
            id: 'daylight',
            name: 'Daylight',
            vars: {
                'color-scheme': 'light',
                '--bg': '#eef2f7',
                '--surface': '#ffffff',
                '--board': '#d5deea',
                '--text': '#1b2838',
                '--muted': '#526174',
                '--border': '#bcc8d6',
                '--accent': '#2456c7',
                '--accent-text': '#ffffff'
            }
        },
        {
            id: 'midnight',
            name: 'Midnight',
            vars: {
                'color-scheme': 'dark',
                '--bg': '#10151f',
                '--surface': '#1b2331',
                '--board': '#27334a',
                '--text': '#edf1f7',
                '--muted': '#a3afc0',
                '--border': '#3a475c',
                '--accent': '#ffc857',
                '--accent-text': '#1a1503'
            }
        },
        {
            id: 'plum',
            name: 'Plum',
            vars: {
                'color-scheme': 'dark',
                '--bg': '#2a1430',
                '--surface': '#3b1f43',
                '--board': '#54305e',
                '--text': '#fbeffc',
                '--muted': '#cfb0d4',
                '--border': '#6d4577',
                '--accent': '#ff9e7a',
                '--accent-text': '#33110a'
            }
        },
        {
            id: 'seaside',
            name: 'Seaside',
            vars: {
                'color-scheme': 'light',
                '--bg': '#dff1f4',
                '--surface': '#f8fdfe',
                '--board': '#a9d5dd',
                '--text': '#0d3340',
                '--muted': '#3f6572',
                '--border': '#8fbfc9',
                '--accent': '#c23a22',
                '--accent-text': '#ffffff'
            }
        }
    ]
});
