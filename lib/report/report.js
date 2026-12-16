// report.html's script, inlined by report.mjs.
// The cards' heads stick under the page's header: its height in --header-h
const header = document.querySelector('header');
new ResizeObserver(() => document.documentElement.style.setProperty('--header-h', `${header.offsetHeight}px`)).observe(header);

// The choices (view, diff maps, H/V) are kept in the browser for the next report
const store = (k, v) => { try { return v === undefined ? localStorage.getItem(`ca-diff.${k}`) : localStorage.setItem(`ca-diff.${k}`, v); } catch {} };

const diffButton = document.getElementById('show-diff');
const setDiff = (on) => { diffButton.setAttribute('aria-pressed', String(on)); document.body.classList.toggle('show-diff', on); };
setDiff(store('show-diff') !== '0');
diffButton.addEventListener('click', () => {
  const on = diffButton.getAttribute('aria-pressed') !== 'true';
  store('show-diff', on ? '1' : '0');
  setDiff(on);
});

// View: the pill of the soft segmented control slides to the chosen option
const segmented = document.querySelector('fieldset.segmented');
const pill = segmented.querySelector('.pill');
const views = segmented.querySelectorAll('input[name=view]');
const placePill = () => {
  const label = segmented.querySelector('.option:has(:checked)');
  if (!label) return;
  pill.style.transform = `translateX(${label.offsetLeft}px)`;
  pill.style.width = `${label.offsetWidth}px`;
  pill.style.opacity = '1';
};
const setView = (v) => { document.body.dataset.view = v; views.forEach((r) => { r.checked = r.value === v; }); placePill(); };
pill.style.transition = 'none';
setView(store('view') === 'swipe' ? 'swipe' : 'side');
void pill.offsetWidth;
pill.style.transition = '';
segmented.classList.add('ready');
new ResizeObserver(placePill).observe(segmented);
views.forEach((r) => r.addEventListener('change', () => { store('view', r.value); setView(r.value); }));

// The swipe's direction, a button inside the Swipe option. H: old left, new
// right; V: old above, new below. Its click stays in it: when the swipe is not
// the view yet, it only turns the swipe on; then it switches H and V.
const axisButton = document.getElementById('axis');
const setAxis = (a) => {
  document.body.dataset.axis = a;
  axisButton.setAttribute('aria-label', a === 'v' ? 'Swipe across: old above, new below' : 'Swipe down: old left, new right');
  axisButton.title = axisButton.getAttribute('aria-label');
  document.querySelectorAll('.swipe-box').forEach((el) => el.setAttribute('aria-orientation', a === 'v' ? 'vertical' : 'horizontal'));
};
setAxis(store('axis') === 'v' ? 'v' : 'h');
axisButton.addEventListener('click', (e) => {
  e.stopPropagation();
  e.preventDefault();
  if (document.body.dataset.view !== 'swipe') {
    store('view', 'swipe');
    return setView('swipe');
  }
  const a = document.body.dataset.axis === 'v' ? 'h' : 'v';
  store('axis', a);
  setAxis(a);
});

// Swipe: drag (mouse or touch) or click to move the divider; arrow keys move it
// 2%, 10% with Shift; Home and End to the edges. Across in V.
for (const el of document.querySelectorAll('.swipe-box')) {
  let pos = 50;
  const set = (p) => {
    pos = Math.min(100, Math.max(0, p));
    el.style.setProperty('--pos', `${pos}%`);
    el.setAttribute('aria-valuenow', Math.round(pos));
  };
  const at = (e) => {
    const r = el.getBoundingClientRect();
    set(document.body.dataset.axis === 'v' ? ((e.clientY - r.top) / r.height) * 100 : ((e.clientX - r.left) / r.width) * 100);
  };
  el.addEventListener('pointerdown', (e) => { el.setPointerCapture(e.pointerId); at(e); });
  el.addEventListener('pointermove', (e) => { if (el.hasPointerCapture(e.pointerId)) at(e); });
  el.addEventListener('keydown', (e) => {
    const step = e.shiftKey ? 10 : 2;
    const to = { ArrowLeft: pos - step, ArrowUp: pos - step, ArrowRight: pos + step, ArrowDown: pos + step, Home: 0, End: 100 }[e.key];
    if (to === undefined) return;
    e.preventDefault();
    set(to);
  });
}

// Party: a CSS animation of the changed pixels' colours, on while pressed
const party = document.getElementById('party');
party.addEventListener('click', () => {
  const on = party.getAttribute('aria-pressed') !== 'true';
  party.setAttribute('aria-pressed', String(on));
  document.body.classList.toggle('party', on);
});

// Focus: darkens B (CSS) and, over the images, shows a magnifier that follows
// the pointer: B and a copy of its changed pixels, grey and dark, with the
// changed pixels on top, ZOOM times larger, or A on the A side of a swipe
const focusButton = document.getElementById('focus');
const lensEl = document.querySelector('.lens');
const [lensImage, lensUnder, lensMarks] = lensEl.children;
const ZOOM = 2.5;
// How close to a swipe's divider the pointer turns back to normal, in px
const HANDLE_REACH = 24;
focusButton.addEventListener('click', () => {
  const on = focusButton.getAttribute('aria-pressed') !== 'true';
  focusButton.setAttribute('aria-pressed', String(on));
  document.body.classList.toggle('focus', on);
  if (!on) lensEl.classList.remove('on');
});
const showLens = (el, e) => {
  if (!document.body.classList.contains('focus') || !document.body.classList.contains('show-diff')) return lensEl.classList.remove('on');
  // The images' area: inside the element's border
  const box = el.getBoundingClientRect();
  const r = { left: box.left + el.clientLeft, top: box.top + el.clientTop, width: el.clientWidth, height: el.clientHeight };
  const x = e.clientX - r.left;
  const y = e.clientY - r.top;
  if (x < 0 || y < 0 || x > r.width || y > r.height) return lensEl.classList.remove('on');
  // In a swipe, the A side of the divider shows A, without marks. Near the
  // divider, or while dragging it, the pointer is the normal one, to swipe.
  let onA = false;
  if (el.classList.contains('swipe-box')) {
    const v = document.body.dataset.axis === 'v';
    const pos = parseFloat(el.style.getPropertyValue('--pos')) || 50;
    const at = v ? y : x;
    const divider = ((v ? r.height : r.width) * pos) / 100;
    const near = Math.abs(at - divider) <= HANDLE_REACH || el.hasPointerCapture(e.pointerId);
    el.classList.toggle('near-handle', near);
    if (near) return lensEl.classList.remove('on');
    onA = at < divider;
  }
  const size = lensEl.offsetWidth || 220;
  const w = r.width * ZOOM;
  const h = r.height * ZOOM;
  const bx = size / 2 - x * ZOOM;
  const by = size / 2 - y * ZOOM;
  // The image underneath (B, dark, or A) and the marks over B
  const layers = [[lensImage, onA ? el.dataset.a : el.dataset.b], [lensUnder, el.dataset.marks], [lensMarks, el.dataset.marks]];
  for (const [layer, url] of layers) {
    layer.style.backgroundImage = `url("${url}")`;
    layer.style.backgroundSize = `${w}px ${h}px`;
    layer.style.backgroundPosition = `${bx}px ${by}px`;
  }
  lensEl.classList.toggle('on-b', !onA);
  lensEl.style.translate = `${e.clientX - size / 2}px ${e.clientY - size / 2}px`;
  lensEl.classList.add('on');
};
for (const el of document.querySelectorAll('.layers')) {
  el.addEventListener('pointermove', (e) => showLens(el, e));
  el.addEventListener('pointerleave', () => { lensEl.classList.remove('on'); el.classList.remove('near-handle'); });
}

// Theme and colours: the FAB's menu switches the stylesheet of each theme,
// and its dropdown that of each palette, on or off (the script in <head>
// applied the stored ones before the page painted)
const themeMenu = document.getElementById('theme-menu');
const paletteSelect = document.getElementById('palette');
const use = (kind, name) => {
  document.documentElement.dataset[kind] = name;
  for (const s of document.querySelectorAll(`style[data-${kind}]`)) s.media = s.dataset[kind] === name ? 'all' : 'not all';
};
const setTheme = (name) => {
  use('theme', name);
  for (const b of themeMenu.querySelectorAll('[data-theme]')) b.setAttribute('aria-pressed', String(b.dataset.theme === name));
};
setTheme(document.documentElement.dataset.theme);
paletteSelect.value = document.documentElement.dataset.palette;
themeMenu.addEventListener('click', (e) => {
  const b = e.target.closest('button[data-theme]');
  if (!b) return;
  setTheme(b.dataset.theme);
  store('theme', b.dataset.theme);
  themeMenu.hidePopover();
});
// The mode: Auto follows the system, Light and Dark set the colour scheme
const setMode = (mode) => {
  document.documentElement.dataset.mode = mode;
  for (const b of themeMenu.querySelectorAll('button[data-mode]')) b.setAttribute('aria-pressed', String(b.dataset.mode === mode));
};
setMode(document.documentElement.dataset.mode);
themeMenu.addEventListener('click', (e) => {
  const b = e.target.closest('button[data-mode]');
  if (!b) return;
  setMode(b.dataset.mode);
  store('mode', b.dataset.mode);
});
// The colours and the mode stay open to try one after another
paletteSelect.addEventListener('change', () => {
  use('palette', paletteSelect.value);
  store('palette', paletteSelect.value);
});
