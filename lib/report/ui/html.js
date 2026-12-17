// htm bound to Preact: html`<div class=${x}>…</div>` makes Preact elements.
import { h } from 'preact';
import htm from 'htm';
import { DATA } from 'ui/data';

export const html = htm.bind(h);

// An icon of icons.mjs: its versions (Phosphor, pixel, outline), of which the
// theme shows one. The wrapper takes no box (display: contents).
export const Icon = ({ name }) =>
  html`<span class="icons" aria-hidden="true" dangerouslySetInnerHTML=${{ __html: DATA.icons[name] }}></span>`;
