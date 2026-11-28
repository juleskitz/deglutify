// The one recipe screen: the parsed recipe, with swaps and related changes
// handled in place. Nothing here navigates away or jumps the page around.

import { h } from './dom.js';
import { buildRecipe, deriveAdjustments, getAlternative, recommendedSelections } from '../core/adapt.js';
import { sharePanel } from './share-panel.js';

/** Where the user stands: what is undecided and what still needs review. */
function progress(state) {
  const adjustments = deriveAdjustments(state.recipe, state.analysis, state.selections);
  const undecided = state.analysis.filter((i) => {
    if (i.status === 'safe') return false;
    const selected = state.selections[i.index];
    return selected !== 'keep' && !getAlternative(i, selected);
  });
  // Optional extras never block "all set".
  const pending = adjustments.filter((a) => a.recommended && state.toggles[a.id] === undefined);
  const accepted = new Set(adjustments.filter((a) => state.toggles[a.id]).map((a) => a.id));
  return { adjustments, undecided, pending, accepted };
}

const owned = (adjustments, index) => adjustments.filter((a) => a.sources[0] === index);

/** Opens the first thing that still needs the user, searching from `after`. */
export function nextOpen(state, after = -1) {
  const { undecided, pending } = progress(state);
  const waiting = [...undecided.map((i) => i.index), ...pending.map((a) => a.sources[0])].sort((a, b) => a - b);
  return waiting.find((i) => i > after) ?? waiting[0] ?? null;
}

const icon = (kind) =>
  h('span', { class: `icon ${kind}`, 'aria-hidden': 'true' }, { warn: '!', done: '✓', add: '+' }[kind] || '');

export function recipeView(state, actions) {
  const { recipe, analysis } = state;
  const { adjustments, undecided, pending, accepted } = progress(state);
  const result = buildRecipe(recipe, analysis, state.selections, accepted, new Set(pending.map((a) => a.id)));
  const byId = new Map(adjustments.map((a) => [a.id, a]));
  const flagged = analysis.filter((i) => i.status !== 'safe');

  // Re-render while keeping the tapped element where it is on screen.
  const update = (anchor, change) => actions.update(anchor, change);

  const advanceIfDone = (index) => {
    const now = progress(state);
    const stillHere = now.pending.some((a) => a.sources[0] === index);
    if (!stillHere) state.open = nextOpen(state, index);
  };

  const decide = (adj, value, anchor) => update(anchor, () => {
    if (value === undefined) delete state.toggles[adj.id];
    else state.toggles[adj.id] = value;
    if (value !== undefined && state.open === adj.sources[0]) advanceIfDone(state.open);
  });

  const choose = (index, value) => update(`row-${index}`, () => {
    state.selections[index] = value;
    state.changing = false;
    state.customOpen = false;
    advanceIfDone(index);
  });

  const reviewButtons = (adj, anchor) => {
    const choice = state.toggles[adj.id];
    const id = `${anchor}-${adj.id}`;
    if (choice === undefined) {
      return h('div', { class: 'decide' },
        h('button', { type: 'button', id: `${id}-yes`, class: 'small primary', 'aria-label': `Accept: ${adj.title}`, onclick: () => decide(adj, true, anchor) }, 'Accept'),
        h('button', { type: 'button', id: `${id}-no`, class: 'small', 'aria-label': `Skip: ${adj.title}`, onclick: () => decide(adj, false, anchor) }, 'Skip'));
    }
    return h('div', { class: 'decide' },
      h('span', { class: choice ? 'state-done' : 'state-skip' }, choice ? '✓ Accepted' : 'Skipped'),
      h('button', { type: 'button', id: `${id}-undo`, class: 'link', 'aria-label': `Undo: ${adj.title}`, onclick: () => decide(adj, undefined, anchor) }, 'Undo'));
  };

  function options(item) {
    const selected = state.selections[item.index];
    const ranked = [...item.alternatives].sort((a, b) => Boolean(b.recommended) - Boolean(a.recommended));
    const customValue = typeof selected === 'object' ? selected.custom : '';
    const applyCustom = (event) => {
      event.preventDefault();
      const value = event.target.elements.custom.value.trim();
      if (value) choose(item.index, { custom: value });
    };
    return [
      h('p', { class: 'toolkit-title' }, 'Choose a substitute'),
      h('div', { class: 'options' }, ranked.map((a) =>
        h('button', {
          type: 'button', id: `opt-${item.index}-${a.id}`, class: 'option',
          'aria-pressed': String(selected === a.id), onclick: () => choose(item.index, a.id),
        },
        h('span', { class: 'option-title' }, a.label.replace('{match}', item.match.text),
          a.recommended && h('em', { class: 'badge' }, 'Recommended')),
        a.note && h('span', { class: 'note' }, a.note)))),
      h('div', { class: 'decide' },
        h('button', { type: 'button', id: `opt-${item.index}-keep`, class: 'small', 'aria-pressed': String(selected === 'keep'), onclick: () => choose(item.index, 'keep') }, 'Keep original'),
        h('button', { type: 'button', id: `opt-${item.index}-own`, class: 'small', 'aria-expanded': String(!!state.customOpen), onclick: () => { update(`opt-${item.index}-own`, () => { state.customOpen = !state.customOpen; }); document.getElementById(`custom-${item.index}`)?.focus({ preventScroll: true }); } }, 'My own…')),
      state.customOpen && h('form', { class: 'custom', onsubmit: applyCustom },
        h('input', { type: 'text', name: 'custom', id: `custom-${item.index}`, value: customValue, placeholder: 'e.g. cassava flour', 'aria-label': `Your substitute for ${item.line}` }),
        h('button', { type: 'submit', class: 'small primary' }, 'Use')),
    ];
  }

  function toolkit(item) {
    const selected = state.selections[item.index];
    const alternative = getAlternative(item, selected);
    const decided = selected === 'keep' || alternative;
    const changes = owned(adjustments, item.index)
      .sort((a, b) => Number(b.recommended) - Number(a.recommended));
    const unanswered = changes.filter((a) => a.recommended && state.toggles[a.id] === undefined);
    return h('div', { class: 'toolkit', id: `kit-${item.index}` },
      (!decided || state.changing) && h('p', { class: 'why' }, item.why),
      !decided || state.changing
        ? options(item)
        : h('div', { class: 'chosen' },
            h('span', {}, selected === 'keep' ? 'Keeping the original.' : `Using ${alternative.label.replace('{match}', item.match.text)}.`),
            h('button', { type: 'button', id: `change-${item.index}`, class: 'link', onclick: () => update(`change-${item.index}`, () => { state.changing = true; }) }, 'Change')),
      decided && !state.changing && changes.length > 0 && [
        h('div', { class: 'row' },
          h('p', { class: 'toolkit-title' }, 'Because of this swap'),
          unanswered.length > 1 && h('button', {
            type: 'button', class: 'link', id: `all-${item.index}`,
            onclick: () => update(`row-${item.index}`, () => {
              for (const adj of unanswered) state.toggles[adj.id] = true;
              advanceIfDone(item.index);
            }),
          }, 'Accept all')),
        h('ul', { class: 'changes' }, changes.map((adj) =>
          h('li', { class: adj.recommended && state.toggles[adj.id] === undefined ? 'review' : '' },
            h('span', { class: 'option-title' }, adj.title, !adj.recommended && h('em', { class: 'badge muted' }, 'Optional')),
            h('span', { class: 'note' }, adj.reason),
            reviewButtons(adj, `row-${item.index}`)))),
      ]);
  }

  function ingredientRow(entry) {
    const item = analysis[entry.index];
    if (item.status === 'safe') return h('li', { class: 'ing' }, icon('none'), h('span', {}, entry.text));

    const selected = state.selections[item.index];
    const swapped = Boolean(getAlternative(item, selected));
    const kept = selected === 'keep';
    const open = state.open === item.index;
    const toReview = owned(pending, item.index).length;
    const problem = item.status === 'contains' ? 'Contains gluten' : 'Check the label';
    const status = swapped ? (entry.removed ? 'Left out' : 'Swapped') : kept ? `Kept · ${problem.toLowerCase()}` : problem;

    return h('li', { class: `ing flagged ${swapped ? 'done' : 'warn'} ${open ? 'open' : ''}` },
      h('button', {
        type: 'button', class: 'ing-row', id: `row-${item.index}`, 'aria-expanded': String(open),
        onclick: () => update(`row-${item.index}`, () => {
          state.open = open ? null : item.index;
          state.changing = false;
          state.customOpen = false;
        }),
      },
      icon(swapped ? 'done' : 'warn'),
      h('span', { class: 'ing-body' },
        entry.removed ? h('s', {}, entry.text) : h('span', { class: 'ing-text' }, entry.text),
        entry.was && h('span', { class: 'was' }, `was: ${entry.was}`),
        h('span', { class: 'ing-status' }, status,
          toReview > 0 && h('span', { class: 'chip-review' }, `${toReview} to review`))),
      h('span', { class: 'chevron', 'aria-hidden': 'true' }, open ? '▴' : '▾')),
      open && toolkit(item));
  }

  // Ingredients that an adjustment adds (xanthan gum, etc.).
  function addedRow(entry) {
    const adj = byId.get(entry.adjId);
    return h('li', { id: `new-${adj.id}`, class: `ing added ${entry.pending ? 'review' : 'done'}` },
      icon(entry.pending ? 'add' : 'done'),
      h('span', { class: 'ing-body' },
        h('span', { class: 'ing-text' }, entry.text),
        h('span', { class: 'ing-status' }, entry.pending ? 'New · needs your OK' : 'Added'),
        entry.pending && reviewButtons(adj, `new-${adj.id}`)));
  }

  const segment = (s) => (s.changed ? h('mark', { title: s.was ? `Was: ${s.was}` : 'Added' }, s.text) : s.text);

  function stepRow(step, key) {
    const notes = step.pending ? [step.adjId] : step.review;
    return h('li', { id: key, class: step.pending ? 'review added' : notes.length ? 'review' : '' },
      h('span', {}, step.segments.map(segment)),
      notes.map((id) => h('div', { class: 'step-note' },
        h('span', { class: 'note' }, step.pending ? `Suggested new step · ${byId.get(id).reason}` : `Needs review: ${byId.get(id).title}`),
        reviewButtons(byId.get(id), key))));
  }

  // Keys stay the same as added steps come and go.
  let original = 0;
  const stepRows = result.steps.map((step) =>
    stepRow(step, step.added ? `step-${step.adjId}` : `step-${original++}`));

  const useSuggested = () => update('suggest', () => {
    const suggested = recommendedSelections(analysis);
    for (const item of undecided) state.selections[item.index] = suggested[item.index];
    state.changing = false;
    state.open = nextOpen(state);
  });

  function goNext() {
    const target = nextOpen(state, state.open ?? -1);
    state.open = target;
    state.changing = false;
    actions.render();
    document.getElementById(`row-${target}`)?.scrollIntoView({ block: 'start', behavior: 'smooth' });
  }

  const todo = [
    undecided.length && `${undecided.length} to choose`,
    pending.length && `${pending.length} to review`,
  ].filter(Boolean).join(' · ');
  const stillGluten = !todo && result.unresolved.length > 0;
  const host = recipe.sourceUrl && new URL(recipe.sourceUrl).hostname;
  // Check-label items the user left as written, so recipients are told too.
  const checks = flagged
    .filter((i) => i.status === 'check' && !getAlternative(i, state.selections[i.index]))
    .map((i) => i.line);

  return h('section', { class: 'recipe' },
    h('h1', {}, recipe.title),
    h('p', { class: 'meta' }, [recipe.servings, host && h('a', { href: recipe.sourceUrl, target: '_blank', rel: 'noopener noreferrer' }, host)]
      .filter(Boolean).flatMap((part, n) => (n ? [' · ', part] : [part]))),
    !flagged.length && h('p', { class: 'meta' }, 'We didn’t find gluten in these ingredients. Still check labels on anything packaged.'),

    h('div', { class: 'row' },
      h('h2', {}, 'Ingredients'),
      undecided.length > 1 && h('button', { type: 'button', id: 'suggest', class: 'link', onclick: useSuggested }, 'Use all recommended')),
    h('ul', { class: 'ingredients' }, result.ingredients.map((e) => (e.added ? addedRow(e) : ingredientRow(e)))),

    result.steps.length > 0 && [
      h('h2', {}, 'Instructions'),
      h('ol', { class: 'steps' }, stepRows),
    ],

    h('div', { class: `actionbar ${todo || stillGluten ? '' : 'complete'}` },
      // Only a fully reviewed recipe can be shared.
      !todo && state.sharing && sharePanel(state, result, checks),
      h('p', { class: 'status', role: 'status' },
        todo || (stillGluten ? '⚠ Still contains gluten' : flagged.length ? '✓ All set' : 'Ready')),
      h('div', { class: 'buttons' },
        todo
          ? h('button', { type: 'button', id: 'next', class: 'small primary', onclick: goNext }, 'Next')
          : [
              h('button', {
                type: 'button', id: 'share', class: 'small primary', 'aria-expanded': String(!!state.sharing),
                onclick: () => { state.sharing = !state.sharing; actions.render(); },
              }, 'Share'),
              h('button', { type: 'button', class: 'small', onclick: () => window.print() }, 'Print'),
            ],
        h('button', { type: 'button', class: 'small', onclick: () => actions.go('input') }, 'New'))),
  );
}
