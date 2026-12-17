// Focus's magnifier: over the images it follows the pointer and shows B and a
// copy of its changed pixels, grey and dark, with the changed pixels on top,
// ZOOM times larger; or A, on the A side of a swipe. Near a swipe's divider,
// or while dragging it, the pointer is the normal one, to swipe.
import { effect, signal } from '@preact/signals';
import { html } from 'ui/html';
import { axis, focus, showDiff } from 'ui/state';

const ZOOM = 2.5;
const SIZE = 220;
// How close to a swipe's divider the pointer turns back to normal, in px
const HANDLE_REACH = 24;

const lens = signal(null);
export const hideLens = () => { lens.value = null; };
// Focus or Diff off: no magnifier
effect(() => { if (!focus.value || !showDiff.value) hideLens(); });

/**
 * On a pointer move over a .layers element: places the magnifier, or hides it.
 * Returns whether the pointer is near a swipe's divider.
 * @param {HTMLElement} el  the .layers element (its border is left out)
 * @param {PointerEvent} e
 * @param {{a: string, b: string, marks: string}} urls
 * @param {number} [pos]  in a swipe, the divider's place, 0-100
 */
export const moveLens = (el, e, urls, pos) => {
  if (!focus.value || !showDiff.value) return (hideLens(), false);
  const box = el.getBoundingClientRect();
  const r = { left: box.left + el.clientLeft, top: box.top + el.clientTop, width: el.clientWidth, height: el.clientHeight };
  const x = e.clientX - r.left;
  const y = e.clientY - r.top;
  if (x < 0 || y < 0 || x > r.width || y > r.height) return (hideLens(), false);
  let onA = false;
  if (pos !== undefined) {
    const v = axis.value === 'v';
    const at = v ? y : x;
    const divider = ((v ? r.height : r.width) * pos) / 100;
    if (Math.abs(at - divider) <= HANDLE_REACH || el.hasPointerCapture?.(e.pointerId)) return (hideLens(), true);
    onA = at < divider;
  }
  lens.value = {
    image: onA ? urls.a : urls.b,
    marks: urls.marks,
    onB: !onA,
    size: `${r.width * ZOOM}px ${r.height * ZOOM}px`,
    at: `${SIZE / 2 - x * ZOOM}px ${SIZE / 2 - y * ZOOM}px`,
    translate: `${e.clientX - SIZE / 2}px ${e.clientY - SIZE / 2}px`,
  };
  return false;
};

// The magnifier: the image underneath (B, dark, or A) and the marks over B,
// in two layers, so B darkens as in the page and its marks do not
export const Lens = () => {
  const l = lens.value;
  const layer = (url) => ({ backgroundImage: `url("${url}")`, backgroundSize: l.size, backgroundPosition: l.at });
  return html`<div class=${`lens${l ? ' on' : ''}${l?.onB ? ' on-b' : ''}`} aria-hidden="true" style=${l ? { translate: l.translate } : {}}>
    ${l && html`<span class="lens-image" style=${layer(l.image)}></span><span class="lens-marks lens-under" style=${layer(l.marks)}></span><span class="lens-marks" style=${layer(l.marks)}></span>`}
  </div>`;
};
