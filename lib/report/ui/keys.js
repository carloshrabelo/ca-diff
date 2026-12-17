// Keys, not while typing nor with Ctrl, Alt or Cmd: j and k (or n and p) the
// next and previous card; a approves the current card and x rejects it (again
// takes it back to pending), and once judged goes to the next; o opens or
// closes it; d Diff; f Focus; v the next view; / the filter, and Escape clears
// and leaves it.
import { useEffect } from 'preact/hooks';
import { VIEWS, current, focus, judge, open, search, setOpen, showDiff, view, visible } from 'ui/state';

const cardEl = (key) => document.querySelector(`.card[data-key="${CSS.escape(key)}"]`);
// The card nearest the top of the screen, under the header
const nearest = () => {
  const top = document.querySelector('header').offsetHeight + 24;
  return visible.value.find((c) => cardEl(c.key)?.getBoundingClientRect().bottom > top);
};
const currentCard = () => visible.value.find((c) => c.key === current.value);

// Marks a card current and scrolls it to just under the header, once the page
// has drawn the change
export const goTo = (c) => {
  if (!c) return;
  current.value = c.key;
  requestAnimationFrame(() => {
    const el = cardEl(c.key);
    if (!el) return;
    el.style.scrollMarginTop = `${document.querySelector('header').offsetHeight + 16}px`;
    el.scrollIntoView({ block: 'start', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  });
};
const step = (by) => {
  const list = visible.value;
  if (!list.length) return;
  const c = currentCard();
  // With no current card yet, the first key goes to the one at the top
  if (!c) return goTo(nearest() ?? list[0]);
  goTo(list[Math.min(list.length - 1, Math.max(0, list.indexOf(c) + by))]);
};
const verdict = (status) => {
  const c = currentCard() ?? nearest();
  if (!c) return;
  const list = visible.value;
  const next = list[list.indexOf(c) + 1];
  const judged = judge(c, status);
  // Judged: on to the next card still shown; taken back: stay
  if (!judged) return goTo(c);
  const after = visible.value;
  goTo(after.includes(c) ? next ?? c : next ?? after[0]);
};

export const useKeys = () => useEffect(() => {
  const onKey = (e) => {
    if (e.ctrlKey || e.altKey || e.metaKey) return;
    const field = e.target.closest?.('input, select, textarea, [contenteditable]');
    if (field) {
      if (e.key === 'Escape' && field.id === 'search') { search.value = ''; field.value = ''; field.blur(); }
      return;
    }
    const act = {
      j: () => step(1), n: () => step(1),
      k: () => step(-1), p: () => step(-1),
      a: () => verdict('approved'),
      x: () => verdict('rejected'),
      o: () => { const c = currentCard() ?? nearest(); if (c) { setOpen(c, !open.value.has(c.key)); goTo(c); } },
      d: () => { showDiff.value = !showDiff.value; },
      f: () => { focus.value = !focus.value; },
      v: () => { view.value = VIEWS[(VIEWS.indexOf(view.value) + 1) % VIEWS.length]; },
      '/': () => document.getElementById('search')?.focus(),
    }[e.key];
    if (!act) return;
    e.preventDefault();
    act();
  };
  document.addEventListener('keydown', onKey);
  return () => document.removeEventListener('keydown', onKey);
}, []);
