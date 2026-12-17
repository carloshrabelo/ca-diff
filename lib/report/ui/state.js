// The report's state, in signals: what the page shows (Diff, Focus, Party,
// the view and its settings), the look (theme, palette, mode), the review
// (each card's verdict, which cards are open, the filter and the sort) and the
// current card. The choices are kept in the browser (localStorage, ca-diff.*)
// for the next report; the verdicts per comparison.
import { signal, computed, effect } from '@preact/signals';
import { DATA } from 'ui/data';

export const store = (k, v) => {
  try {
    if (v === undefined) return localStorage.getItem(`ca-diff.${k}`);
    localStorage.setItem(`ca-diff.${k}`, v);
  } catch {}
};
// A signal kept in the browser: read once, written on every change
const kept = (key, initial, { read = (v) => v, write = String } = {}) => {
  const stored = store(key);
  const s = signal(stored === null || stored === undefined ? initial : read(stored, initial));
  effect(() => store(key, write(s.value)));
  return s;
};
const oneOf = (list) => (v, fallback) => (list.includes(v) ? v : fallback);

// What shows
export const showDiff = kept('show-diff', true, { read: (v) => v !== '0', write: (v) => (v ? '1' : '0') });
export const focus = signal(false);
export const party = signal(false);
export const VIEWS = ['side', 'swipe', 'onion'];
export const view = kept('view', 'side', { read: oneOf(VIEWS) });
export const axis = kept('axis', 'h', { read: oneOf(['h', 'v']) });
export const onion = kept('onion', 50, { read: (v) => Math.min(100, Math.max(0, Number(v) || 0)) });

// The look: the script in <head> applied the stored ones before the page
// painted; from here on, the menu switches them
const root = document.documentElement;
export const theme = kept('theme', root.dataset.theme, { read: oneOf(DATA.themes.map((t) => t.name)) });
export const palette = kept('palette', root.dataset.palette, { read: oneOf(DATA.palettes.map((p) => p.name)) });
export const mode = kept('mode', 'auto', { read: oneOf(['auto', 'light', 'dark']) });
const use = (kind, name) => {
  root.dataset[kind] = name;
  for (const s of document.querySelectorAll(`style[data-${kind}]`)) s.media = s.dataset[kind] === name ? 'all' : 'not all';
};
effect(() => use('theme', theme.value));
effect(() => use('palette', palette.value));
effect(() => { root.dataset.mode = mode.value; });

// The body's classes and data, which the stylesheets read
effect(() => {
  const b = document.body;
  b.classList.toggle('show-diff', showDiff.value);
  b.classList.toggle('focus', focus.value);
  b.classList.toggle('party', party.value);
  b.dataset.view = view.value;
  b.dataset.axis = axis.value;
  b.style.setProperty('--onion', String(onion.value / 100));
});

// The cards: one per snapshot that changed. A card's key is its name and its
// changed pixels, so a verdict lapses when the change changes.
export const cards = DATA.cards.map((c) => ({ ...c, key: `${c.name}:${c.diff ?? ''}` }));

// Verdicts: approved or rejected, per card key; a card without one is pending
export const STATUSES = ['pending', 'approved', 'rejected'];
export const verdicts = kept(`verdicts:${DATA.compare}`, {}, {
  read: (v) => { try { return JSON.parse(v) ?? {}; } catch { return {}; } },
  write: JSON.stringify,
});
export const statusOf = (c) => verdicts.value[c.key] ?? 'pending';
// Open cards: the pending ones to begin with; a verdict closes its card
export const open = signal(new Set(cards.filter((c) => statusOf(c) === 'pending').map((c) => c.key)));
export const setOpen = (c, on) => {
  const next = new Set(open.value);
  if (on) next.add(c.key);
  else next.delete(c.key);
  open.value = next;
};
// Giving a card the verdict it has takes it back to pending, and opens it
export const judge = (c, status) => {
  const next = { ...verdicts.value };
  const undo = next[c.key] === status;
  if (undo) delete next[c.key];
  else next[c.key] = status;
  verdicts.value = next;
  setOpen(c, undo);
  return !undo;
};

// The filter: a text in the name, the statuses shown, and the sort
export const search = signal('');
export const shown = kept('shown', new Set(STATUSES), {
  read: (v) => new Set(v.split(',').filter((s) => STATUSES.includes(s))),
  write: (s) => [...s].join(','),
});
export const toggleShown = (status) => {
  const next = new Set(shown.value);
  if (next.has(status)) next.delete(status);
  else next.add(status);
  shown.value = next;
};
export const SORTS = { name: 'Name', most: 'Most changed', least: 'Least changed' };
export const sort = kept('sort', 'name', { read: oneOf(Object.keys(SORTS)) });

// An added, removed or resized snapshot counts as the most changed
const pixels = (c) => c.diff ?? Infinity;
const byName = (a, b) => a.name.localeCompare(b.name);
export const visible = computed(() => {
  const q = search.value.trim().toLowerCase();
  const list = cards.filter((c) => (!q || c.name.toLowerCase().includes(q)) && shown.value.has(statusOf(c)));
  const by = { name: byName, most: (a, b) => pixels(b) - pixels(a) || byName(a, b), least: (a, b) => pixels(a) - pixels(b) || byName(a, b) };
  return list.sort(by[sort.value]);
});
export const counts = computed(() => {
  const n = { pending: 0, approved: 0, rejected: 0 };
  for (const c of cards) n[statusOf(c)]++;
  return n;
});

// The current card, for the keys
export const current = signal(null);
