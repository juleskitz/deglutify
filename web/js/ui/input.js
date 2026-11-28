import { h } from './dom.js';
import { importFromUrl } from '../core/fetch.js';
import { extractFromText } from '../core/extract.js';
import { SAMPLES } from '../data/samples.js';

export function inputView(state, { openRecipe, render }) {
  const error = h('p', { class: 'error', role: 'alert' });
  const isLink = state.inputMode === 'link';

  const field = isLink
    ? h('input', {
        id: 'recipe-input', type: 'url', inputmode: 'url', autocomplete: 'off',
        placeholder: 'https://example.com/best-banana-bread', value: state.draftUrl,
        oninput: (e) => { state.draftUrl = e.target.value; },
      })
    : h('textarea', {
        id: 'recipe-input', rows: '10',
        placeholder: 'Paste the entire recipe page here',
        'aria-describedby': 'paste-tip',
        oninput: (e) => { state.draftText = e.target.value; },
        // Pasting a complete recipe opens it right away, no button needed.
        onpaste: (e) => setTimeout(() => {
          state.draftText = e.target.value;
          const recipe = extractFromText(state.draftText);
          if (recipe?.steps.length) openRecipe(recipe);
        }),
      }, state.draftText);

  const submit = h('button', { class: 'primary', type: 'submit' }, 'Find the gluten');

  async function onSubmit(event) {
    event.preventDefault();
    error.textContent = '';
    if (!isLink) {
      const recipe = extractFromText(state.draftText);
      if (recipe) openRecipe(recipe);
      else error.textContent = 'Add an “Ingredients” heading, with one ingredient per line below it.';
      return;
    }
    submit.disabled = true;
    submit.textContent = 'Reading recipe…';
    try {
      openRecipe(await importFromUrl(state.draftUrl));
    } catch (err) {
      error.textContent = err.message;
      submit.disabled = false;
      submit.textContent = 'Find the gluten';
    }
  }

  const tab = (mode, label) =>
    h('button', {
      type: 'button', class: 'tab', 'aria-pressed': String(state.inputMode === mode),
      onclick: () => { state.inputMode = mode; render(); },
    }, label);

  return h('section', {},
    h('h1', {}, 'Make it gluten-friendly. Your way.'),
    h('p', { class: 'lead' }, 'Add a recipe, pick the swaps you like, and everything else updates to match.'),
    h('div', { class: 'tabs', role: 'group', 'aria-label': 'Input type' }, tab('text', 'Paste text'), tab('link', 'Recipe link')),
    h('form', { class: 'card', onsubmit: onSubmit, novalidate: 'novalidate' },
      h('label', { for: 'recipe-input' }, isLink ? 'Link to a recipe' : 'Recipe text'),
      !isLink && h('p', { class: 'tip', id: 'paste-tip' },
        h('strong', {}, 'No need to tidy it up: paste the entire page. '),
        'Select all, copy, and paste it below. We’ll pick out the recipe and skip the stories and ads.'),
      field,
      isLink && h('p', { class: 'hint' }, 'Only the ingredients and instructions are read. On the web, links may pass through a reader service.'),
      !isLink && h('p', { class: 'hint' }, 'The recipe opens as soon as you paste.'),
      error,
      submit,
    ),
    h('h2', {}, 'Or try a sample'),
    h('div', { class: 'chips' },
      SAMPLES.map((s) => h('button', { type: 'button', class: 'chip', onclick: () => openRecipe(s) }, s.title))),
  );
}
