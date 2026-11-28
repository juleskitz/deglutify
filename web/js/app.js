// App state and screen switching. State lives in memory only (no storage in MVP).
import { analyzeIngredients } from './core/detect.js';
import { inputView } from './ui/input.js';
import { recipeView, nextOpen } from './ui/recipe.js';
import { sharedView } from './ui/shared.js';
import { decodeShared } from './core/share.js';

const state = {
  screen: 'input',
  inputMode: 'text',
  draftUrl: '',
  draftText: '',
  recipe: null,
  analysis: [],
  selections: {},
  toggles: {}, // adjustment id -> true (accepted) | false (skipped)
  open: null, // ingredient index whose toolkit is showing
  changing: false,
  customOpen: false,
  sharing: false,
  sourceNote: '',
  shared: null, // recipe opened from a share link
};

const views = { input: inputView, recipe: recipeView, shared: sharedView };
const root = document.getElementById('app');

function render() {
  const focused = document.activeElement?.id;
  const scroll = window.scrollY;
  root.replaceChildren(views[state.screen](state, actions));
  window.scrollTo(0, scroll);
  if (focused) document.getElementById(focused)?.focus({ preventScroll: true });
}

// Applies a change and re-renders so the anchor element doesn't move on screen.
function update(anchorId, change) {
  const before = document.getElementById(anchorId)?.getBoundingClientRect().top;
  change();
  render();
  const after = document.getElementById(anchorId)?.getBoundingClientRect().top;
  if (before != null && after != null) window.scrollBy(0, after - before);
  // Changes made from an ingredient: make sure its toolkit isn't cut off.
  if (anchorId.startsWith('row-')) reveal();
}

// Scrolls only as far as needed to show the open toolkit, never past its top.
function reveal() {
  const open = root.querySelector('.ing.open');
  const bar = root.querySelector('.actionbar');
  if (!open || !bar) return;
  const { top, bottom } = open.getBoundingClientRect();
  const hidden = bottom - (window.innerHeight - bar.offsetHeight - 8);
  const distance = Math.min(hidden, top - 8);
  if (distance > 0) window.scrollBy({ top: distance, behavior: 'smooth' });
}

function show(screen) {
  state.screen = screen;
  render();
  window.scrollTo(0, 0);
}

// Screens are history entries so the browser and Android back button work.
function go(screen) {
  state.sharing = false;
  // Drop any "#r=…" so the address matches what is on screen.
  history.pushState({ screen }, '', location.pathname + location.search);
  show(screen);
}

function openRecipe(recipe) {
  state.recipe = recipe;
  state.analysis = analyzeIngredients(recipe);
  state.selections = {};
  state.toggles = {};
  state.changing = false;
  state.customOpen = false;
  state.sourceNote = '';
  state.open = nextOpen(state);
  go('recipe');
}

const actions = { render, update, go, openRecipe };

window.addEventListener('popstate', (e) => {
  if (location.hash.startsWith('#r=')) return openSharedLink();
  const screen = e.state?.screen || 'input';
  show(screen === 'recipe' && !state.recipe ? 'input' : screen);
});
document.querySelector('[data-home]').addEventListener('click', () => go('input'));

async function openSharedLink() {
  try {
    state.shared = await decodeShared(location.hash.slice(3));
  } catch {
    state.shared = null;
  }
  history.replaceState({ screen: 'shared' }, '');
  show('shared');
}
// Fires when a share link is pasted into a tab that already has the app open.
window.addEventListener('hashchange', () => {
  if (location.hash.startsWith('#r=')) openSharedLink();
});

if (location.hash.startsWith('#r=')) {
  openSharedLink();
} else {
  history.replaceState({ screen: 'input' }, '');
  render();
}
