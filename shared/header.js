// <site-header></site-header>: the site name, links and the Appearance menu.
customElements.define('site-header', class extends HTMLElement {
    connectedCallback() {
        this.innerHTML = `
            <header class="site-header">
                <a class="site-name" href="${JG.root}index.html">Just Games</a>
                <nav class="site-links">
                    ${JG.backend.isAvailable ? `<a class="button-quiet" href="${JG.root}account.html">Account</a>` : ''}
                    <a class="button-quiet" href="${JG.root}records.html">Records</a>
                    <button type="button" class="button-quiet" popovertarget="appearance-menu">Appearance</button>
                </nav>
            </header>
            <div id="appearance-menu" class="appearance-menu" popover></div>`;

        const menu = this.querySelector('#appearance-menu');
        for (const setting of JG.appearance.settings) menu.append(this.createPicker(setting));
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
