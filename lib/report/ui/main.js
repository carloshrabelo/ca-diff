// report.html's interface, in Preact with htm and signals (vendor/, inlined
// by report.mjs through an import map): the header, the cards, the theme menu
// and Focus's magnifier.
import { render } from 'preact';
import { Card } from 'ui/card';
import { Header } from 'ui/header';
import { html } from 'ui/html';
import { useKeys } from 'ui/keys';
import { Lens } from 'ui/lens';
import { ThemeMenu } from 'ui/menu';
import { cards, visible } from 'ui/state';

const App = () => {
  useKeys();
  const list = visible.value;
  return html`<${Header} />
    <main>
      ${list.map((c) => html`<${Card} key=${c.key} c=${c} />`)}
      ${!cards.length && html`<p class="empty">No snapshot differs.</p>`}
      ${cards.length > 0 && !list.length && html`<p class="empty">No snapshot matches the filter.</p>`}
    </main>
    <${ThemeMenu} />
    <${Lens} />`;
};

render(html`<${App} />`, document.getElementById('app'));
