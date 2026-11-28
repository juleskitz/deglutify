// Read-only view of a recipe someone shared by link. All content is untrusted
// and rendered as text.

import { h } from './dom.js';
import { sharedToText, webUrl } from '../core/share.js';

export function sharedView(state, actions) {
  const r = state.shared;
  if (!r) {
    return h('section', {},
      h('h1', {}, 'That link didn’t work'),
      h('p', {}, 'It may have been cut off when it was sent. Ask for it again, or ask for the recipe as text.'),
      h('button', { type: 'button', class: 'primary', onclick: () => actions.go('input') }, 'Adapt a recipe'));
  }
  const url = webUrl(r.source);

  async function copy(event) {
    const button = event.currentTarget;
    try {
      await navigator.clipboard.writeText(sharedToText(r));
      button.textContent = 'Copied ✓';
    } catch {
      button.textContent = 'Copy unavailable';
    }
  }

  return h('section', { class: 'recipe' },
    h('h1', {}, r.title),
    h('p', { class: 'meta' }, ['Shared with you', r.servings].filter(Boolean).join(' · ')),
    r.gluten.length > 0 && h('div', { class: 'warning', role: 'alert' },
      h('strong', {}, '⚠ Still contains gluten: '), r.gluten.join('; ')),
    r.checks.length > 0 && h('div', { class: 'notice' },
      h('strong', {}, 'Check the label: '), r.checks.join('; ')),
    h('p', { class: 'hint' }, 'Someone else chose these swaps. Check every label for your own needs.'),
    h('h2', {}, 'Ingredients'),
    h('ul', { class: 'ingredients' }, r.ingredients.map((i) =>
      h('li', { class: 'ing' },
        h('span', { class: 'ing-body' },
          i.changed ? h('mark', {}, i.text) : i.text,
          i.was && h('span', { class: 'was' }, `was: ${i.was}`))))),
    r.steps.length > 0 && [
      h('h2', {}, 'Instructions'),
      h('ol', { class: 'steps' }, r.steps.map((step) =>
        h('li', {}, step.map((p) => (p.changed ? h('mark', {}, p.text) : p.text))))),
    ],
    r.source && h('p', { class: 'hint' }, 'Source: ',
      url ? h('a', { href: url, target: '_blank', rel: 'noopener noreferrer nofollow' }, new URL(url).hostname) : r.source),
    h('div', { class: 'actionbar' },
      h('div', { class: 'buttons' },
        h('button', { type: 'button', class: 'small', onclick: copy }, 'Copy'),
        h('button', { type: 'button', class: 'small', onclick: () => window.print() }, 'Print')),
      h('button', { type: 'button', class: 'small primary', onclick: () => actions.go('input') }, 'Adapt your own')),
  );
}
