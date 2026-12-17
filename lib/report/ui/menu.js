// The theme button at the bottom right (the FAB) and its menu: the themes,
// each in its font; Auto, Light or Dark; and the colours, a dropdown of the
// palettes with a swatch each (where the browser styles a select's options).
// Picking a theme closes the menu; the mode and the colours keep it open, to
// try one after another.
import { useRef } from 'preact/hooks';
import { DATA } from 'ui/data';
import { Icon, html } from 'ui/html';
import { mode, palette, theme } from 'ui/state';

const MODES = { auto: 'Auto', light: 'Light', dark: 'Dark' };

export const ThemeMenu = () => {
  const menu = useRef(null);
  return html`<div class="theme-fab">
    <button type="button" class="fab" popovertarget="theme-menu" aria-label="Theme" title="Theme"><${Icon} name="palette" /></button>
    <div ref=${menu} id="theme-menu" class="theme-menu" popover="auto">
      <div class="themes" role="group" aria-label="Theme">
        ${DATA.themes.map((t) => html`<button type="button" data-theme=${t.name} aria-pressed=${theme.value === t.name}
          onClick=${() => { theme.value = t.name; menu.current.hidePopover(); }}><span style=${{ fontFamily: t.font }}>${t.label}</span></button>`)}
      </div>
      <div class="modes" role="group" aria-label="Mode">
        ${Object.entries(MODES).map(([m, label]) => html`<button type="button" data-mode=${m} aria-pressed=${mode.value === m}
          onClick=${() => { mode.value = m; }}>${label}</button>`)}
      </div>
      <label class="palette">Colours
        <select id="palette" value=${palette.value} onChange=${(e) => { palette.value = e.currentTarget.value; }}>
          <button><selectedcontent></selectedcontent></button>
          ${DATA.palettes.map((p) => html`<option value=${p.name}>
            <span class="swatch" aria-hidden="true" style=${{ '--a': p.swatch[0], '--b': p.swatch[1], '--c': p.swatch[2] }}></span>${p.label}</option>`)}
        </select>
      </label>
    </div>
  </div>`;
};
