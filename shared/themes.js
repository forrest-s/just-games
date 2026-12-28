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
        },
        {
            id: 'linen',
            name: 'Linen',
            vars: {
                'color-scheme': 'light',
                '--bg': '#f6f0e4',
                '--surface': '#fffcf5',
                '--board': '#e6d9c0',
                '--text': '#33291c',
                '--muted': '#69583f',
                '--border': '#cdbb9a',
                '--accent': '#9a4a14',
                '--accent-text': '#ffffff'
            }
        },
        {
            id: 'blossom',
            name: 'Blossom',
            vars: {
                'color-scheme': 'light',
                '--bg': '#fdeef3',
                '--surface': '#fffafc',
                '--board': '#f5cbd9',
                '--text': '#43182a',
                '--muted': '#7d4459',
                '--border': '#e3a9bd',
                '--accent': '#b3205f',
                '--accent-text': '#ffffff'
            }
        },
        {
            id: 'lavender',
            name: 'Lavender',
            vars: {
                'color-scheme': 'light',
                '--bg': '#f0edfa',
                '--surface': '#fdfcff',
                '--board': '#d5ccf0',
                '--text': '#271f45',
                '--muted': '#5b5180',
                '--border': '#b9add9',
                '--accent': '#5b36b8',
                '--accent-text': '#ffffff'
            }
        },
        {
            id: 'ember',
            name: 'Ember',
            vars: {
                'color-scheme': 'dark',
                '--bg': '#1c1310',
                '--surface': '#2a1d18',
                '--board': '#432c23',
                '--text': '#fbeee6',
                '--muted': '#d0b0a0',
                '--border': '#66473a',
                '--accent': '#ff8a4c',
                '--accent-text': '#2b1004'
            }
        },
        {
            id: 'carbon',
            name: 'Carbon',
            vars: {
                'color-scheme': 'dark',
                '--bg': '#000000',
                '--surface': '#121212',
                '--board': '#222222',
                '--text': '#f5f5f5',
                '--muted': '#ababab',
                '--border': '#404040',
                '--accent': '#5ee0f0',
                '--accent-text': '#00262b'
            }
        }
    ]
});
