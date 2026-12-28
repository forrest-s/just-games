// <site-header></site-header>: the site name, links and the Appearance menu.
customElements.define('site-header', class extends HTMLElement {
    connectedCallback() {
        this.innerHTML = `
            <header class="site-header">
                <a class="site-name" href="${JG.root}index.html${this.section()}">${
                    this.isHome() ? '' : '<span class="back-arrow" aria-hidden="true"></span>'}Just Games</a>
                <nav class="site-links">
                    ${JG.backend.isAvailable ? `<a class="button-quiet" id="account-link" href="${JG.root}account.html"></a>` : ''}
                    <a class="button-quiet" href="${JG.root}records.html">Records</a>
                    <button type="button" class="button-quiet" popovertarget="appearance-menu">Appearance</button>
                </nav>
            </header>
            <div id="appearance-menu" class="appearance-menu" popover></div>`;

        const menu = this.querySelector('#appearance-menu');
        for (const setting of JG.appearance.settings) menu.append(this.createPicker(setting));

        this.showAccount();
        window.addEventListener('justgames:account', () => this.showAccount());
        window.addEventListener('storage', event => { if (event.key === JG.account.sessionKey) this.showAccount(); });
    }

    // The link says who is signed in, once they have chosen a name.
    showAccount() {
        const link = this.querySelector('#account-link');
        if (!link) return;
        const name = JG.account.read()?.name;
        link.textContent = name ?? 'Account';
        if (name) link.setAttribute('aria-label', `Account: ${name}`);
        else link.removeAttribute('aria-label');
    }

    isHome() {
        const { pathname } = new URL(JG.root);
        return [pathname, `${pathname}index.html`].includes(location.pathname);
    }

    // Leaving a game goes back to its part of the home page, such as '#cards'.
    section() {
        const [, id] = /\/games\/([^/]+)\//.exec(location.pathname) ?? [];
        const game = JG.games?.find(game => game.id === id);
        return game ? `#${game.category}` : '';
    }

    createPicker(setting) {
        const group = document.createElement('fieldset');
        const legend = document.createElement('legend');
        legend.textContent = setting.label;
        group.append(legend);

        const current = JG.appearance.current(setting);
        for (const option of setting.options) {
            const label = document.createElement('label');
            label.className = 'appearance-option';

            const input = document.createElement('input');
            input.type = 'radio';
            input.name = `appearance-${setting.id}`;
            input.value = option.id;
            input.checked = option === current;
            input.addEventListener('change', () => JG.appearance.choose(setting, option));

            // The swatch gets the option's own variables, so it previews itself.
            const swatch = document.createElement('span');
            swatch.setAttribute('aria-hidden', 'true');
            swatch.innerHTML = setting.preview(option);
            JG.appearance.setVars(swatch, option.vars);

            label.append(input, swatch, option.name);
            group.append(label);
        }
        return group;
    }
});
