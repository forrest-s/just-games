// Appearance settings (theme, card deck, later maybe dice).
// Each setting is a list of options, and each option is a set of CSS variables.
// The header builds its Appearance menu from whatever is registered here.
JG.appearance = {
    settings: [],

    // setting: { id, label, preview, options: [{ id, name, vars }] }
    // `preview` returns the HTML for an option's swatch. The first option is the default.
    register(setting) {
        this.settings.push(setting);
        this.apply(setting, this.current(setting));
    },

    current(setting) {
        const savedId = JG.storage.get(`appearance.${setting.id}`);
        return setting.options.find(option => option.id === savedId) ?? setting.options[0];
    },

    choose(setting, option) {
        JG.storage.set(`appearance.${setting.id}`, option.id);
        this.apply(setting, option);
    },

    apply(setting, option) {
        this.setVars(document.documentElement, option.vars);
        if (option.vars['--surface']) this.colorBrowser(option.vars['--surface']);
    },

    // Matches a phone's status bar to the header.
    colorBrowser(color) {
        let meta = document.querySelector('meta[name="theme-color"]');
        if (!meta) {
            meta = document.createElement('meta');
            meta.name = 'theme-color';
            document.head.append(meta);
        }
        meta.content = color;
    },

    // Applies what is saved, after it has changed.
    applyAll() {
        for (const setting of this.settings) this.apply(setting, this.current(setting));
    },

    setVars(element, vars) {
        for (const [name, value] of Object.entries(vars)) {
            element.style.setProperty(name, value);
        }
    }
};
