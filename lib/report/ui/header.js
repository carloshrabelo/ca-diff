// The page's header, kept at the top while scrolling: the title and summary;
// the controls (Focus, Party and Diff; the view, with the swipe's direction
// and the onion skin's opacity inside their options); and the review bar (the
// filter, the sort, a tag per status that shows or hides its cards, the count
// and the keys). Its height goes to --header-h, under which the cards' heads
// stick.
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { DATA } from 'ui/data';
import { Icon, html } from 'ui/html';
import { STATUSES, SORTS, axis, cards, counts, focus, onion, party, search, shown, showDiff, sort, toggleShown, view } from 'ui/state';

const Ref = ({ name }) => html`<span class="ref"><${Icon} name="branch" />${name}</span>`;

const Toggle = ({ id, on, icon, label, cls = 'tool', title, onClick }) =>
  html`<button type="button" class=${`seg-button ${cls}`} id=${id} aria-pressed=${on} title=${title} onClick=${onClick}><${Icon} name=${icon} />${label}</button>`;

const choose = (v) => { view.value = v; };
const Option = ({ v, icon, label, children }) => html`<span class="option">
  <label><input type="radio" name="view" value=${v} checked=${view.value === v} onChange=${() => choose(v)} /><${Icon} name=${icon} />${label}</label>${children}
</span>`;

// The view: a soft segmented control whose pill slides to the chosen option
// (not on its first placement)
const ViewSwitch = () => {
  const frame = useRef(null);
  const [pill, setPill] = useState(null);
  const [slides, setSlides] = useState(false);
  const place = () => {
    const o = frame.current?.querySelector('.option:has(:checked)');
    if (o) setPill({ x: o.offsetLeft, w: o.offsetWidth });
  };
  useEffect(() => { if (pill && !slides) requestAnimationFrame(() => setSlides(true)); }, [pill]);
  useLayoutEffect(place, [view.value]);
  useEffect(() => {
    const ro = new ResizeObserver(place);
    ro.observe(frame.current);
    return () => ro.disconnect();
  }, []);
  // The swipe's direction: pressed while another view shows, it only turns
  // the swipe on; then it switches H (old left, new right) and V (old above,
  // new below)
  const turn = (e) => {
    e.preventDefault();
    if (view.value !== 'swipe') return choose('swipe');
    axis.value = axis.value === 'v' ? 'h' : 'v';
  };
  const axisLabel = axis.value === 'v' ? 'Swipe across: old above, new below' : 'Swipe down: old left, new right';
  return html`<fieldset ref=${frame} class=${`segmented soft${pill ? ' ready' : ''}`} title="View (v)"><legend>View</legend>
    <span class="pill" aria-hidden="true" style=${pill ? { transform: `translateX(${pill.x}px)`, width: `${pill.w}px`, opacity: 1, transition: slides ? '' : 'none' } : {}}></span>
    <${Option} v="side" icon="side" label="Side by side" />
    <${Option} v="swipe" icon="swipe" label="Swipe">
      <button type="button" class="inner" id="axis" aria-label=${axisLabel} title=${axisLabel} onClick=${turn}><${Icon} name="h" /><${Icon} name="v" /></button>
    <//>
    <${Option} v="onion" icon="onion" label="Onion">
      <input type="range" class="onion-range" id="onion" min="0" max="100" value=${onion.value}
        aria-label="Baseline's opacity over Latest" title="Baseline's opacity over Latest"
        onInput=${(e) => { onion.value = Number(e.currentTarget.value); choose('onion'); }} />
    <//>
  </fieldset>`;
};

const LABELS = { pending: 'To review', approved: 'Approved', rejected: 'Rejected' };
const Toolbar = () => {
  const n = counts.value;
  const done = n.approved + n.rejected;
  return html`<div class="toolbar">
    <input type="search" id="search" placeholder="Filter by name" aria-label="Filter the snapshots by name" title="Filter (/)"
      value=${search.value} onInput=${(e) => { search.value = e.currentTarget.value; }} onSearch=${(e) => { search.value = e.currentTarget.value; }} />
    <label class="sort">Sort
      <select id="sort" value=${sort.value} onChange=${(e) => { sort.value = e.currentTarget.value; }}>
        ${Object.entries(SORTS).map(([k, label]) => html`<option value=${k}>${label}</option>`)}
      </select>
    </label>
    <div class="tags" role="group" aria-label="Show">
      ${STATUSES.map((s) => html`<button type="button" class=${`tag ${s}`} aria-pressed=${shown.value.has(s)}
        title=${`${shown.value.has(s) ? 'Hide' : 'Show'} ${LABELS[s].toLowerCase()}`} onClick=${() => toggleShown(s)}>
        <span class="dot" aria-hidden="true"></span>${LABELS[s]}<span class="count">${n[s]}</span></button>`)}
    </div>
    <span class=${`progress${cards.length && done === cards.length ? ' done' : ''}`} aria-live="polite">${cards.length ? `${done} of ${cards.length} reviewed` : ''}</span>
    <span class="keys" aria-hidden="true"><kbd>j</kbd><kbd>k</kbd> next, previous · <kbd>a</kbd> approve · <kbd>x</kbd> reject · <kbd>o</kbd> open · <kbd>d</kbd> diff · <kbd>f</kbd> focus · <kbd>v</kbd> view · <kbd>/</kbd> filter</span>
  </div>`;
};

export const Header = () => {
  const ref = useRef(null);
  useEffect(() => {
    const ro = new ResizeObserver(() => document.documentElement.style.setProperty('--header-h', `${ref.current.offsetHeight}px`));
    ro.observe(ref.current);
    return () => ro.disconnect();
  }, []);
  return html`<header ref=${ref}>
    <h1>Baseline <${Ref} name=${DATA.refA} /> <span class="vs">vs</span> Latest <${Ref} name=${DATA.refB} /></h1>
    <p class="meta">${DATA.changed} of ${DATA.total} snapshots differ · generated <time datetime=${DATA.created}>${DATA.createdText}</time></p>
    <div class="controls">
      <div class="segmented soft diff-group" role="group" aria-label="Diff">
        <${Toggle} id="focus" on=${focus.value} icon="focus" label="Focus" title="Focus (f)" onClick=${() => { focus.value = !focus.value; }} />
        <${Toggle} id="party" on=${party.value} icon="party" label="Party" onClick=${() => { party.value = !party.value; }} />
        <${Toggle} id="show-diff" cls="primary" on=${showDiff.value} icon="diff" label="Diff" title="Diff (d)" onClick=${() => { showDiff.value = !showDiff.value; }} />
      </div>
      <${ViewSwitch} />
    </div>
    <${Toolbar} />
  </header>`;
};
