// Share options, shown inside the bottom bar so the recipe stays put.

import { h } from './dom.js';
import { CONFIG } from '../config.js';
import { encodeShared, sharedToText, toShared } from '../core/share.js';

const isLocalOnly = (url) => /^(?:file|capacitor):|\/\/(?:localhost|127\.0\.0\.1|\[::1\])/.test(url);

export function sharePanel(state, result, checks) {
  const baseUrl = CONFIG.publicUrl || `${location.origin}${location.pathname}`;
  const status = h('p', { class: 'hint', role: 'status' });
  const fallback = h('textarea', { class: 'fallback', rows: '3', readonly: 'readonly', hidden: true, 'aria-label': 'Text to copy' });
  const current = () => toShared(result, {
    servings: state.recipe.servings,
    source: state.recipe.sourceUrl || state.sourceNote,
    checks,
  });

  // The link is prepared ahead of time: share sheets and the clipboard only
  // work while the browser still sees the tap that asked for them.
  let link = '';
  let latest = 0;
  const linkButtons = [];
  async function prepare() {
    const version = ++latest;
    link = '';
    for (const b of linkButtons) b.disabled = true;
    try {
      const encoded = await encodeShared(current());
      if (version !== latest) return;
      link = `${baseUrl}#r=${encoded}`;
      for (const b of linkButtons) b.disabled = false;
    } catch {
      status.textContent = 'A link isn’t available for this recipe. Share it as text.';
    }
  }

  async function copy(value, done) {
    try {
      await navigator.clipboard.writeText(value);
      fallback.hidden = true;
      status.textContent = done;
    } catch {
      fallback.value = value;
      fallback.hidden = false;
      fallback.select();
      status.textContent = 'Couldn’t copy automatically. Copy the text below.';
    }
  }

  async function send(data, value) {
    try {
      await navigator.share(data);
    } catch (err) {
      if (err.name !== 'AbortError') copy(value, 'Sharing isn’t available, so we copied it instead.');
    }
  }

  const button = (label, onclick, isLink) => {
    const el = h('button', { type: 'button', class: 'small', onclick }, label);
    if (isLink) linkButtons.push(el);
    return el;
  };
  const canSend = typeof navigator.share === 'function';

  const row = (kind, buttons) => h('div', { class: 'share-row' }, h('span', {}, kind), h('div', { class: 'buttons' }, buttons));

  const panel = h('div', { class: 'share-panel', id: 'share-panel' },
    !state.recipe.sourceUrl && h('label', { class: 'source' }, 'Where’s this from? (optional)',
      h('input', {
        type: 'text', id: 'source-note', maxlength: '500', value: state.sourceNote,
        placeholder: 'Link, book, or “Grandma”',
        oninput: (e) => { state.sourceNote = e.target.value; prepare(); },
      })),
    row('Link', [
      canSend && button('Send', () => send({ title: result.title, url: link }, link), true),
      button('Copy', () => copy(link, 'Link copied.'), true),
    ]),
    row('Text', [
      canSend && button('Send', () => {
        const text = sharedToText(current());
        send({ title: result.title, text }, text);
      }),
      button('Copy', () => copy(sharedToText(current()), 'Recipe copied.')),
    ]),
    isLocalOnly(baseUrl) && h('p', { class: 'hint' }, 'This link only opens on this computer until the app is published.'),
    status,
    fallback,
  );
  prepare();
  return panel;
}
