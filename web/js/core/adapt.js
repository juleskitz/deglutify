// Turns the user's swap choices into (1) suggested adjustments and (2) the
// final recipe. Pure functions: nothing here mutates the original recipe.
//
// selections: { [ingredientIndex]: alternativeId | 'keep' | { custom: 'text' } }
//             (missing = not decided yet)
// accepted:   Set of adjustment ids the user accepted (applied to the recipe)
// pending:    Set of adjustment ids still awaiting review (marked, not applied)

import { BAKED_TYPES, detectRecipeType, maskSafe } from './detect.js';
import { RULES } from './knowledge.js';
import { formatAmount, formatTeaspoons, parseQuantity, toFlourCups } from './quantity.js';

// Teaspoons of xanthan gum per cup of gluten-free flour.
const XANTHAN_PER_CUP = { cookie: 0.25, cake: 0.5, pancake: 0.5, muffin: 0.75, pastry: 0.75, bread: 1.5, pizza: 2 };

export function getAlternative(item, selection) {
  if (!selection) return null;
  if (typeof selection === 'object') {
    const name = selection.custom.trim();
    return name ? { id: 'custom', label: name, name, effects: ['label-check'] } : null;
  }
  const found = item.alternatives.find((a) => a.id === selection);
  return found ? { ...found, name: found.name.replace('{match}', item.match.text) } : null;
}

export function recommendedSelections(analysis) {
  const out = {};
  for (const item of analysis) {
    if (item.status === 'safe') continue;
    const pick = item.alternatives.find((a) => a.recommended) || item.alternatives[0];
    if (pick) out[item.index] = pick.id;
  }
  return out;
}

function chosen(analysis, selections) {
  return analysis
    .map((item) => ({ item, alternative: getAlternative(item, selections[item.index]) }))
    .filter((c) => c.alternative);
}

/** Suggested knock-on changes for the current selections. */
export function deriveAdjustments(recipe, analysis, selections) {
  const type = detectRecipeType(recipe);
  const baked = BAKED_TYPES.has(type);
  const picks = chosen(analysis, selections);
  const effects = new Map(); // effect id -> picks that asked for it
  for (const pick of picks) {
    for (const effect of pick.alternative.effects) {
      if (!effects.has(effect)) effects.set(effect, []);
      effects.get(effect).push(pick);
    }
  }

  const flourCups = (list) => {
    let total = 0;
    for (const { item, alternative } of list) {
      let cups = toFlourCups(item.quantity?.qty, item.quantity?.unit);
      if (cups == null) return null;
      const plus = item.quantity.rest.match(/^(?:plus|\+)\s+/i);
      if (plus) {
        const extra = parseQuantity(item.quantity.rest.slice(plus[0].length));
        cups += toFlourCups(extra.qty, extra.unit) || 0;
      }
      total += cups * (alternative.ratio || 1);
    }
    return total;
  };

  const out = [];
  const indexes = (list) => list.map((p) => p.item.index);
  const flourPicks = picks.filter((p) => p.item.isFlour);
  const add = (adj) => out.push({ recommended: true, ...adj });
  const wants = (id) => effects.has(id);
  const from = (effect) => indexes(effects.get(effect));

  if (wants('binder') && baked) {
    const perCup = XANTHAN_PER_CUP[type];
    const cups = flourCups(effects.get('binder'));
    const alreadyThere = recipe.ingredients.some((l) => /xanthan|psyllium/i.test(l));
    if (!alreadyThere) {
      const amount = cups ? formatTeaspoons(cups * perCup) : `${formatTeaspoons(perCup)} per cup of flour`;
      add({
        id: 'xanthan', sources: from('binder'), kind: 'ingredient', title: `Add ${amount} xanthan gum`,
        reason: 'Replaces the structure gluten would give. Whisk it into the flour.',
        ingredient: `${amount} xanthan gum`,
        step: 'Whisk the xanthan gum into the flour blend before combining with anything wet.', atStart: true,
      });
    }
  }
  if (wants('leavening')) {
    const cups = flourCups(effects.get('leavening'));
    const powder = cups ? formatTeaspoons(cups * 1.5) : '1½ tsp per cup of flour';
    const salt = cups ? formatTeaspoons(cups * 0.25) : '¼ tsp per cup of flour';
    add({
      id: 'leavening', sources: from('leavening'), kind: 'ingredient', title: `Add ${powder} baking powder and ${salt} salt`,
      reason: 'Your flour no longer has the leavening built in.',
      ingredient: `${powder} baking powder (gluten-free) + ${salt} salt`,
    });
  }
  if (wants('extra-egg') && baked) {
    add({
      id: 'extra-egg', sources: from('extra-egg'), kind: 'ingredient', title: 'Add 1 extra egg',
      reason: 'Nut flours need more binding.', ingredient: '1 extra large egg',
      step: 'Add the extra egg along with the other wet ingredients.', atStart: true,
    });
  }
  if (wants('extra-liquid') && baked) {
    add({
      id: 'extra-liquid', sources: from('extra-liquid'), kind: 'ingredient', recommended: false, title: 'Add 1–2 tbsp extra liquid if the batter looks stiff',
      reason: 'Gluten-free flours absorb more moisture.', ingredient: '1–2 tbsp milk or water, as needed',
    });
  }
  // Yeast doughs already sit while rising; an extra rest would over-proof them.
  if (wants('rest') && baked && type !== 'bread' && type !== 'pizza') {
    const verb = type === 'cookie' || type === 'pastry' ? 'Chill the dough' : 'Rest the batter or dough';
    add({
      id: 'rest', sources: from('rest'), kind: 'step', title: `${verb} for 30 minutes before baking`,
      reason: 'Lets the starches hydrate, so the result is less gritty.',
      step: `${verb} for 30 minutes before baking.`, beforeBake: true,
    });
  }
  if (wants('spoon-flour') && baked) {
    add({
      id: 'weigh-flour', sources: from('spoon-flour'), kind: 'step', recommended: false, title: 'Weigh the flour, or spoon and level it',
      reason: 'Scooping packs in too much and makes bakes dry.',
      step: 'Spoon the gluten-free flour into the measuring cup and level it off (do not scoop).', atStart: true,
    });
  }
  if (wants('lower-temp') && baked) {
    add({
      id: 'lower-temp', sources: from('lower-temp'), kind: 'temperature', title: 'Lower oven temperature by 25°F / 15°C',
      reason: 'Almond flour browns faster.', deltaF: -25, deltaC: -15,
    });
  }
  if (wants('bake-longer') && baked) {
    add({
      id: 'bake-longer', sources: from('bake-longer'), kind: 'time', title: type === 'cookie' ? 'Add 1–2 minutes of bake time' : 'Bake about 10% longer',
      reason: 'Gluten-free bakes often set more slowly. Check at the original time first.',
      addMinutes: type === 'cookie' ? [1, 2] : null, factor: type === 'cookie' ? null : 1.1,
    });
  }
  if ((type === 'bread' || type === 'pizza') && picks.some((p) => p.item.isFlour)) {
    add({
      id: 'no-knead', sources: indexes(flourPicks), kind: 'step', title: 'Skip long kneading and the second rise',
      reason: 'There is no gluten to develop, and the dough collapses if over-proofed.',
      step: 'Mix for 3–5 minutes instead of kneading. Shape with wet hands and give it a single rise.', atStart: true,
    });
    if (type === 'bread') {
      add({
        id: 'internal-temp', sources: indexes(flourPicks), kind: 'step', title: 'Bake until the center reads 205–210°F (96–99°C)',
        reason: 'Gluten-free bread can look done while still gummy.',
        step: 'Check that the center of the loaf reads 205–210°F (96–99°C), then cool completely before slicing.',
      });
    }
  }

  const note = (effect, id, title, reason, step, extra = {}) => {
    if (wants(effect)) add({ id, sources: from(effect), kind: 'step', title, reason, step, ...extra });
  };
  note('slurry', 'slurry', 'Add cornstarch as a cold slurry', 'Cornstarch clumps if added straight to hot liquid.',
    'Stir the cornstarch into an equal amount of cold water, add it to the simmering liquid, and cook 1–2 minutes until thickened.',
    { afterThickening: true });
  note('simmer-longer', 'simmer', 'Simmer a few extra minutes', 'Rice flour can taste gritty if undercooked.',
    'Simmer 3–5 minutes longer than written so the rice flour loses any grittiness.');
  note('pasta', 'pasta', 'Check pasta early and salt the water well', 'Gluten-free pasta turns mushy quickly.',
    'Cook gluten-free noodles by their package time, taste 2 minutes early, stir often, and reserve some cooking water.',
    { atStart: true });
  note('zoodles', 'zoodles', 'Don’t boil the zucchini noodles', 'They release water and go soft.',
    'Salt and drain the zucchini noodles, then sauté 2–3 minutes just before serving.');
  note('grain-time', 'grain-time', 'Cook the new grain by its own package timing', 'Cooking time and liquid differ from the original grain.',
    'Follow the package liquid ratio and cooking time for the replacement grain; adjust the simmer time to match.',
    { atStart: true });
  note('watch-browning', 'browning', 'Watch for faster or uneven browning', 'Gluten-free crumbs and doughs color differently.',
    'Start checking a few minutes early and rely on texture, not color alone.',
    { atStart: true });
  note('toast-bread', 'toast', 'Toast the gluten-free bread first', 'It holds up better and tastes fresher.',
    'Lightly toast the gluten-free bread before using it.',
    { recommended: false, atStart: true });
  note('warm-bread', 'warm', 'Warm wraps or tortillas before folding', 'Cold gluten-free wraps crack.',
    'Warm the tortillas or wraps in a dry pan until pliable.', { atStart: true });
  note('season', 'season', 'Taste and adjust salt', 'Coconut aminos are less salty and sweeter.', 'Taste before serving and add salt if needed.');

  if (picks.some((p) => p.item.isFlour) && recipe.steps.some((s) => /flour(?:ed|ing)? (?:the |a |your )?(?:work )?(?:surface|counter|board|pan)|lightly floured|dust (?:with|the)/i.test(s))) {
    add({
      id: 'dusting', sources: indexes(flourPicks), kind: 'step', title: 'Use gluten-free flour for dusting too',
      reason: 'The recipe flours a surface or pan, which is easy to miss.',
      step: 'Use gluten-free flour (or rice flour) for dusting surfaces, hands, and pans.', atStart: true,
    });
  }
  if (picks.length) {
    add({
      id: 'cross-contact', sources: indexes(picks), kind: 'step', recommended: false, title: 'Add a cross-contact reminder',
      reason: 'Important for celiac disease.',
      step: 'Use clean pans, colanders, boards, and utensils that have not touched gluten.', atStart: true,
    });
  }
  if (wants('label-check')) {
    add({
      id: 'labels', sources: from('label-check'), kind: 'step', title: 'Remind me to check labels',
      reason: 'Some swaps are only safe if the brand says gluten-free.',
      step: 'Before cooking, confirm packaged ingredients are labeled gluten-free.', atStart: true,
    });
  }
  return out;
}

function rewriteIngredient(item, alternative) {
  const { line, match } = item;
  if (!alternative.name) return null; // omitted
  const ratio = alternative.ratio || 1;
  let head = line.slice(0, match.start);
  const tail = line.slice(match.end);
  const q = item.quantity;
  if (ratio !== 1 && q?.qty != null && head.startsWith(q.qtyText)) {
    const amount = q.qtyMax
      ? `${formatAmount(q.qty * ratio, null)}–${formatAmount(q.qtyMax * ratio, q.unit)}`
      : formatAmount(q.qty * ratio, q.unit);
    // Parenthetical weights would be wrong after rescaling, so drop them.
    let between = head.slice(q.qtyText.length).replace(/\([^)]*\)/g, '').trimStart();
    // "1 cup plus 1 tablespoon": the second amount has to be rescaled too.
    const plus = between.match(/^(plus|\+)\s+/i);
    if (plus) {
      const extra = parseQuantity(between.slice(plus[0].length));
      if (extra.qty != null) {
        between = `${plus[1]} ${formatAmount(extra.qty * ratio, extra.unit)} ${extra.rest}`.trimEnd() + ' ';
      }
    }
    head = `${amount} ${between}`;
  }
  // Avoid "gluten-free gluten-free ..." and stray doubled words.
  return `${head}${alternative.name}${tail}`.replace(/\s{2,}/g, ' ').trim();
}

// Phrases to swap inside instruction text, longest first.
function stepAliases(picks) {
  const aliases = [];
  const flourPicks = picks.filter((p) => p.item.isFlour);
  for (const { item, alternative } of picks) {
    if (!alternative.name) continue;
    const short = alternative.name.replace(/\s*\([^)]*\)/g, '');
    aliases.push({ from: item.match.text.toLowerCase(), to: short });
    // Steps often use the last word only: "add the noodles", "pour in the sauce".
    const rule = RULES.find((r) => r.id === item.ruleId);
    if (['pasta', 'egg-noodles', 'asian-noodles'].includes(rule?.id)) {
      const word = /noodle/i.test(short) ? 'noodles' : 'pasta';
      for (const from of ['spaghetti', 'noodles', 'pasta']) {
        if (item.match.text.toLowerCase().includes(from)) aliases.push({ from, to: `gluten-free ${word}`.replace('gluten-free noodles', short) });
      }
    }
    if (rule?.id === 'breadcrumbs') aliases.push({ from: 'breadcrumbs', to: short }, { from: 'panko', to: short });
    if (rule?.id === 'soy-sauce') aliases.push({ from: 'soy sauce', to: short });
  }
  if (flourPicks.length) {
    const to = flourPicks[0].alternative.name.replace(/\s*\([^)]*\)/g, '');
    aliases.push({ from: 'flour', to, isBareFlour: true });
  }
  const seen = new Set();
  return aliases
    .filter((a) => !seen.has(a.from) && seen.add(a.from))
    .sort((a, b) => b.from.length - a.from.length);
}

const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Returns [{start, end, text}] replacements for ingredient mentions in a step. */
function ingredientEdits(step, aliases) {
  let masked = maskSafe(step);
  // "pasta water" / "pasta sauce" are not the ingredient itself.
  masked = masked.replace(/\bpasta (?=water|sauce|pot)/gi, (m) => ' '.repeat(m.length));
  const edits = [];
  for (const { from, to, isBareFlour } of aliases) {
    const suffix = isBareFlour ? '(?!\\s+(?:the|a|an|your|each)\\b)(?!\\s+tortilla)' : '';
    const re = new RegExp(`\\b${escapeRe(from)}\\b${suffix}`, 'gi');
    let m;
    while ((m = re.exec(masked))) {
      edits.push({ start: m.index, end: m.index + m[0].length, text: to });
      masked = masked.slice(0, m.index) + ' '.repeat(m[0].length) + masked.slice(m.index + m[0].length);
    }
  }
  return edits;
}

const BAKE_WORDS = /\b(?:bake[sd]?|baking(?! (?:soda|powder|sheet|pan|dish))|roast)\b/i;

function temperatureEdits(step, adj) {
  const edits = [];
  const re = /\b(\d{3})(\s*(?:°\s*|º\s*|degrees?\s*)?)(F|C)\b|\b([2-5]\d{2})(\s*(?:degrees?|°|º))(?!\s*[FC]\b)/g;
  let m;
  while ((m = re.exec(step))) {
    const value = +(m[1] || m[4]);
    const unit = m[3] || (value > 260 ? 'F' : 'C');
    if (value < 120 || (unit === 'F' && value < 250)) continue; // internal temps, not oven settings
    const next = value + (unit === 'F' ? adj.deltaF : adj.deltaC);
    const digits = m.index;
    edits.push({ start: digits, end: digits + String(value).length, text: String(next) });
  }
  return edits;
}

function timeEdits(step, adj) {
  const edits = [];
  const re = /\b(\d+)(?:(\s*(?:-|–|to)\s*)(\d+))?(\s*)(minutes?|mins?)\b/gi;
  let m;
  while ((m = re.exec(step))) {
    // Only change durations that belong to baking, judged by the same sentence.
    const sentenceStart = Math.max(step.lastIndexOf('. ', m.index), 0);
    let clause = step.slice(sentenceStart, m.index);
    // "Bake until golden. This should take 25 minutes." refers back one sentence.
    if (/^[.\s]*(?:this|it) (?:should|will|takes?)\b/i.test(clause)) {
      const previous = step.lastIndexOf('. ', sentenceStart - 1);
      clause = step.slice(Math.max(previous, 0), m.index);
    }
    if (!BAKE_WORDS.test(clause) || /\b(?:cool|rest|chill|stand)\w*\b[^.;]*$/i.test(clause)) continue;
    const bump = (n, i) => (adj.addMinutes ? n + adj.addMinutes[i] : Math.round(n * adj.factor));
    const low = +m[1];
    const high = m[3] ? +m[3] : null;
    const text = high
      ? `${bump(low, 0)}${m[2]}${bump(high, 1)}${m[4]}${m[5]}`
      : `${bump(low, adj.addMinutes ? 1 : 0)}${m[4]}${m[5]}`;
    edits.push({ start: m.index, end: m.index + m[0].length, text });
  }
  return edits;
}

// Rewrites whole sentences that contradict gluten-free yeast dough handling,
// so the original method doesn't argue with the accepted advice.
function yeastDoughEdits(step) {
  const edits = [];
  const re = /[^.!?\s][^.!?]*(?:[.!?]|$)/g;
  let m;
  while ((m = re.exec(step))) {
    const sentence = m[0];
    let text = null;
    if (/\bpunch(?:ed)? (?:it |the dough )?down\b|\brise again\b|\bsecond (?:rise|proof)\b/i.test(sentence)) {
      text = 'Skip the second rise: do not punch down or reshape the dough.';
    } else if (/\bknead(?:ing)?\b/i.test(sentence)) {
      text = 'Do not knead. Mix for 3–5 minutes until smooth; the dough will be soft and sticky.';
    } else if (/\b(?:let|allow|leave)\b[^.]*\b(?:rise|proof)\b/i.test(sentence)) {
      text = `Shape the dough now with wet hands (or spread it in its pan). ${sentence}`;
    }
    if (text) edits.push({ start: m.index, end: m.index + sentence.length, text });
  }
  return edits;
}

// With a cornstarch slurry, thickener must not go into the hot fat early.
function slurryEdits(step) {
  const m = step.match(/\b(?:stir|whisk|sprinkle)(?: in| over)? (?:the )?(?:all[- ]purpose )?flour\b[^.!?]*[.!?]?/i);
  if (!m) return [];
  return [{ start: m.index, end: m.index + m[0].length, text: 'Do not add the thickener yet; it goes in later as a slurry.' }];
}

/** Splits text into [{text, changed, was}] segments according to edits. */
function toSegments(source, edits) {
  const sorted = [...edits].sort((a, b) => a.start - b.start);
  const segments = [];
  let cursor = 0;
  for (const e of sorted) {
    if (e.start < cursor) continue;
    if (e.start > cursor) segments.push({ text: source.slice(cursor, e.start), changed: false });
    segments.push({ text: e.text, was: source.slice(e.start, e.end), changed: true });
    cursor = e.end;
  }
  if (cursor < source.length) segments.push({ text: source.slice(cursor), changed: false });
  return segments;
}

export function buildRecipe(recipe, analysis, selections, accepted, pending = new Set()) {
  const picks = chosen(analysis, selections);
  const all = deriveAdjustments(recipe, analysis, selections);
  const applied = all.filter((a) => accepted.has(a.id));
  const waiting = all.filter((a) => pending.has(a.id) && !accepted.has(a.id));
  const shown = [...applied, ...waiting];
  const isPending = (a) => !accepted.has(a.id);

  const ingredients = analysis.map((item) => {
    const alternative = getAlternative(item, selections[item.index]);
    const base = { index: item.index };
    if (!alternative) {
      return { ...base, text: item.line, changed: false, warning: item.status !== 'safe' ? item.status : null };
    }
    const text = rewriteIngredient(item, alternative);
    return text == null
      ? { ...base, text: item.line, changed: true, removed: true }
      : { ...base, text, was: item.line, changed: true };
  });
  for (const adj of shown) {
    if (adj.ingredient) {
      ingredients.push({ text: adj.ingredient, changed: true, added: true, adjId: adj.id, pending: isPending(adj) });
    }
  }

  const aliases = stepAliases(picks);
  // How each kind of adjustment edits existing instruction text.
  const editsFor = (adj, step) => {
    if (adj.kind === 'temperature') return temperatureEdits(step, adj);
    if (adj.kind === 'time') return timeEdits(step, adj);
    if (adj.id === 'no-knead') return yeastDoughEdits(step);
    if (adj.id === 'slurry') return slurryEdits(step);
    return [];
  };
  // Rewritten sentences come first so they win over word-level swaps inside them.
  const priority = (a) => (a.id === 'no-knead' || a.id === 'slurry' ? 0 : 1);
  const rewriting = [...applied].sort((a, b) => priority(a) - priority(b));
  const steps = recipe.steps.map((step) => {
    const method = rewriting.filter((a) => priority(a) === 0).flatMap((a) => editsFor(a, step));
    const numbers = rewriting.filter((a) => priority(a) === 1).flatMap((a) => editsFor(a, step));
    return {
      segments: toSegments(step, [...method, ...ingredientEdits(step, aliases), ...numbers]),
      added: false,
      review: waiting.filter((a) => editsFor(a, step).length).map((a) => a.id),
    };
  });

  const addedStep = (a) => ({
    segments: [{ text: a.step, changed: true }], added: true, adjId: a.id, pending: isPending(a), review: [],
  });
  // If the original sentences get rewritten, a separate step would just repeat them.
  const methodRewritten = recipe.steps.some((s) => yeastDoughEdits(s).length);
  const withStep = shown.filter((a) => a.step && !(a.id === 'no-knead' && methodRewritten));
  // Keep the same order whether a change is pending or accepted.
  withStep.sort((a, b) => all.indexOf(a) - all.indexOf(b));
  const before = withStep.filter((a) => a.beforeBake);
  if (before.length) {
    // Insert ahead of the first step that actually bakes (not just preheats).
    let at = recipe.steps.findIndex((s) => /\bbake\b(?! (?:the )?oven)/i.test(s));
    if (at < 0) at = steps.length;
    steps.splice(at, 0, ...before.map(addedStep));
  }
  const thickening = withStep.filter((a) => a.afterThickening);
  if (thickening.length) {
    const found = steps.findLastIndex((s) => !s.added && /\b(?:simmer|thicken)/i.test(s.segments.map((p) => p.text).join('')));
    steps.splice(found < 0 ? steps.length : found + 1, 0, ...thickening.map(addedStep));
  }
  steps.unshift(...withStep.filter((a) => a.atStart).map(addedStep));
  steps.push(...withStep.filter((a) => !a.atStart && !a.beforeBake && !a.afterThickening).map(addedStep));

  const unresolved = analysis.filter((i) => i.status === 'contains' && !getAlternative(i, selections[i.index]));
  return { title: recipe.title, ingredients, steps, adjustments: applied, unresolved, swapCount: picks.length };
}

/** Plain text of the recipe as approved: pending changes are left out. */
export function recipeToText(result, source) {
  const lines = [result.title, '', 'INGREDIENTS'];
  for (const i of result.ingredients) if (!i.removed && !i.pending) lines.push(`- ${i.text}`);
  lines.push('', 'INSTRUCTIONS');
  result.steps
    .filter((s) => !s.pending)
    .forEach((s, n) => lines.push(`${n + 1}. ${s.segments.map((p) => p.text).join('')}`));
  if (result.unresolved.length) {
    lines.push('', `WARNING: still contains gluten: ${result.unresolved.map((i) => i.line).join('; ')}`);
  }
  if (source) lines.push('', `Adapted with Deglutify from ${source}`);
  return lines.join('\n');
}
