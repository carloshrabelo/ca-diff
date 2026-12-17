// A card per snapshot that changed, as an accordion: its head (name, chip,
// Approve, Reject and the toggle at the right) and, while open, the view
// chosen: A and B side by side, a swipe (A over B, cut at a divider) or an
// onion skin (A see-through over B). A snapshot only one run has shows alone,
// centred; a resized one has no images, only its head.
import { useRef, useState } from 'preact/hooks';
import { DATA, file } from 'ui/data';
import { Icon, html } from 'ui/html';
import { hideLens, moveLens } from 'ui/lens';
import { axis, current, judge, open, setOpen, statusOf, view } from 'ui/state';

const LABEL = { a: 'Baseline', b: 'Latest' };
const Ref = ({ name }) => html`<span class="ref"><${Icon} name="branch" />${name}</span>`;
const Tag = ({ k }) =>
  html`<span class="side"><span class=${`chip ${k === 'a' ? 'baseline' : 'latest'}`}>${LABEL[k]}</span><${Ref} name=${k === 'a' ? DATA.refA : DATA.refB} /></span>`;

const urls = (c) => ({ a: file(c.name, 'a.jpg'), b: file(c.name, 'b.jpg'), marks: file(c.name, 'marks.png') });
// The capture's size, when known, so the page keeps its place while it loads
const Img = ({ c, k, cls = '', alt }) =>
  html`<img class=${cls || undefined} src=${file(c.name, `${k}.jpg`)} alt=${alt ?? `${c.name}: ${LABEL[k]} · ${k === 'a' ? DATA.refA : DATA.refB}`}
    width=${c.w} height=${c.h} loading="lazy" />`;
// The changed pixels in green over B (marks.png), in two copies: underneath,
// white and glowing; on top, unfiltered. CSS shows them while Diff is on.
const Marks = ({ c }) => html`
  <img class="marks-under" src=${file(c.name, 'marks.png')} alt="" loading="lazy" />
  <img class="marks with-diff" src=${file(c.name, 'marks.png')} alt="" loading="lazy" />`;
// The handlers of a .layers element, for Focus's magnifier
const lensOn = (c) => ({
  onPointerMove: (e) => moveLens(e.currentTarget, e, urls(c)),
  onPointerLeave: hideLens,
});

const Side = ({ c }) => html`
  <figure class="a"><figcaption><${Tag} k="a" /></figcaption><a href=${file(c.name, 'a.jpg')}><${Img} c=${c} k="a" /></a></figure>
  <figure class="b"><figcaption><${Tag} k="b" /></figcaption>
    <a class="layers" href=${file(c.name, 'b.jpg')} ...${lensOn(c)}><${Img} c=${c} k="b" /><${Marks} c=${c} /></a>
  </figure>`;

// Swipe: B underneath, A on top of it before the divider. Drag it (mouse or
// touch) or click where it should go; with it focused, the arrow keys move it
// 2%, 10% with Shift, and Home and End take it to the ends. Across in V.
const Swipe = ({ c }) => {
  const [pos, setPos] = useState(50);
  const [near, setNear] = useState(false);
  const ref = useRef(null);
  const set = (p) => setPos(Math.min(100, Math.max(0, p)));
  const at = (e) => {
    const r = ref.current.getBoundingClientRect();
    set(axis.value === 'v' ? ((e.clientY - r.top) / r.height) * 100 : ((e.clientX - r.left) / r.width) * 100);
  };
  const keys = (e) => {
    const step = e.shiftKey ? 10 : 2;
    const to = { ArrowLeft: pos - step, ArrowUp: pos - step, ArrowRight: pos + step, ArrowDown: pos + step, Home: 0, End: 100 }[e.key];
    if (to === undefined) return;
    e.preventDefault();
    set(to);
  };
  const v = axis.value === 'v';
  return html`<figure class="swipe"><figcaption><${Tag} k="a" /><${Tag} k="b" /></figcaption>
    <div ref=${ref} class=${`swipe-box layers${near ? ' near-handle' : ''}`} role="slider" tabindex="0"
      aria-label=${`${c.name}: Baseline ${v ? 'above' : 'on the left'}, Latest ${v ? 'below' : 'on the right'}`}
      aria-orientation=${v ? 'vertical' : 'horizontal'} aria-valuemin="0" aria-valuemax="100" aria-valuenow=${Math.round(pos)}
      style=${{ '--pos': `${pos}%` }}
      onPointerDown=${(e) => { e.currentTarget.setPointerCapture(e.pointerId); at(e); }}
      onPointerMove=${(e) => { if (e.currentTarget.hasPointerCapture(e.pointerId)) at(e); setNear(moveLens(e.currentTarget, e, urls(c), pos)); }}
      onPointerLeave=${() => { hideLens(); setNear(false); }}
      onKeyDown=${keys}>
      <${Img} c=${c} k="b" /><${Marks} c=${c} /><${Img} c=${c} k="a" cls="swipe-top" alt="" />
      <span class="swipe-handle" aria-hidden="true"></span>
    </div></figure>`;
};

// Onion skin: B underneath and A over it, see-through (the slider in the
// Onion option sets how much), and the changed pixels on top
const Onion = ({ c }) => html`<figure class="onion"><figcaption><${Tag} k="a" /><span class="over">over</span><${Tag} k="b" /></figcaption>
  <a class="onion-box layers" href=${file(c.name, 'b.jpg')} ...${lensOn(c)}>
    <${Img} c=${c} k="b" /><${Img} c=${c} k="a" cls="onion-top" alt="" /><${Marks} c=${c} />
  </a></figure>`;

const VIEW = { side: Side, swipe: Swipe, onion: Onion };

// The verdict buttons: pressed shows the card's verdict; pressing it again
// takes the card back to pending
const Verdict = ({ c, status, label, icon }) => {
  const on = statusOf(c) === status;
  return html`<button type="button" class=${`verdict ${status}`} aria-pressed=${on}
    title=${`${label} (${status === 'approved' ? 'a' : 'x'})`} onClick=${() => judge(c, status)}><${Icon} name=${icon} /><span>${label}</span></button>`;
};

export const Card = ({ c }) => {
  const status = statusOf(c);
  const hasBody = !c.note || c.only;
  const isOpen = hasBody && open.value.has(c.key);
  const id = `card-${encodeURIComponent(c.key)}`;
  const chip = c.only
    ? html`<span class=${`chip ${c.only === 'b' ? 'new' : ''}`}>${c.only === 'b' ? 'added' : 'removed'}</span><span class="meta">only in ${LABEL[c.only]}</span>`
    : c.note ? html`<span class="chip">${c.note}</span>`
      : html`<span class="chip changed">${c.diff.toLocaleString('en')} pixels differ</span>`;
  const Body = VIEW[view.value];
  return html`<article class=${['card', status, isOpen ? 'open' : 'closed', c.only === 'b' ? 'added' : c.only === 'a' ? 'removed' : '', current.value === c.key ? 'current' : ''].filter(Boolean).join(' ')}
    data-key=${c.key}>
    <div class="card-head">
      <h2>${c.name}</h2>${chip}
      <div class="card-actions">
        ${c.diff && html`<a class="mr-image" href=${file(c.name, 'with_diff.jpg')} target="_blank"
          title="Latest greyed, with the changed pixels in red: the image for a merge request">with_diff.jpg</a>`}
        <${Verdict} c=${c} status="approved" label="Approve" icon="check" />
        <${Verdict} c=${c} status="rejected" label="Reject" icon="reject" />
        ${hasBody && html`<button type="button" class="toggle" aria-expanded=${isOpen} aria-controls=${id}
          aria-label=${isOpen ? 'Collapse' : 'Expand'} title=${`${isOpen ? 'Collapse' : 'Expand'} (o)`} onClick=${() => setOpen(c, !isOpen)}><${Icon} name="chevron" /></button>`}
      </div>
    </div>
    ${isOpen && html`<div class=${`row${c.only ? ' solo' : ''}`} id=${id}>
      ${c.only
        ? html`<figure class=${c.only}><figcaption><${Tag} k=${c.only} /></figcaption><a href=${file(c.name, `${c.only}.jpg`)}><${Img} c=${c} k=${c.only} /></a></figure>`
        : html`<${Body} c=${c} />`}
    </div>`}
  </article>`;
};
