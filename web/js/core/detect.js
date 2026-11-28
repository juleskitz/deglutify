// Finds gluten in ingredient lines and guesses what kind of dish this is.

import { RULES, SAFE_PATTERNS, FLOUR_RULE_IDS } from './knowledge.js';
import { parseQuantity } from './quantity.js';

/** Replace safe phrases with spaces so offsets stay valid. */
export function maskSafe(text) {
  let out = text;
  for (const pattern of SAFE_PATTERNS) out = out.replace(pattern, (m) => ' '.repeat(m.length));
  return out;
}

const blank = (text) => ' '.repeat(text.length);

/** "Shredded cheese (for cheese naan)": what it is *for* is not what it is. */
const maskPurpose = (text) => text.replace(/\bfor [^,;:()–—]*/gi, blank);

/** Hides bracketed notes, including nested ones, keeping offsets valid. */
function maskNotes(text) {
  let depth = 0;
  return [...text].map((char) => {
    if (char === '(') depth++;
    const hidden = depth > 0;
    if (char === ')') depth = Math.max(0, depth - 1);
    return hidden ? ' '.repeat(char.length) : char;
  }).join('');
}

function findRule(text) {
  for (const rule of RULES) {
    const match = text.match(rule.pattern);
    if (match) return { rule, match };
  }
  return null;
}

export function detectRecipeType(recipe) {
  const title = (recipe.title || '').toLowerCase();
  const ingredients = recipe.ingredients.join(' ').toLowerCase();
  const steps = recipe.steps.join(' ').toLowerCase();
  const has = (re, s = title) => re.test(s);
  const flour = /\bflour\b/.test(ingredients);
  const bakes = /\b(?:bake|oven)\b/.test(steps);

  if (has(/\bpizza\b/)) return 'pizza';
  if (has(/\bcookies?\b|\bbiscotti\b|\bshortbread\b|\bbrownies?\b|\bblondies?\b|\bbars\b/)) return 'cookie';
  if (has(/\bpancakes?\b|\bwaffles?\b|\bcr[eê]pes?\b/)) return 'pancake';
  if (has(/\bmuffins?\b|\bscones?\b|\b(?:banana|zucchini|pumpkin|corn) ?bread\b|\bquick bread\b|\bloaf cake\b/)) return 'muffin';
  if (has(/\bcakes?\b|\bcupcakes?\b/) && !has(/\b(?:crab|fish|salmon) ?cakes?\b/) && flour) return 'cake';
  if (has(/\bpie\b|\btarts?\b|\bgalette\b|\bpastry\b|\bcobbler\b/) && flour) return 'pastry';
  if (/\byeast\b/.test(ingredients) && flour) return 'bread';
  if (flour && bakes && /\b(?:sugar)\b/.test(ingredients) && /\bbaking (?:soda|powder)\b/.test(ingredients)) return 'cake';
  // Flour plus a leavener in the oven is a batter, not a thickened sauce, even
  // without sugar or a helpful title (e.g. cornbread).
  if (flour && bakes && /\bbaking (?:soda|powder)\b/.test(ingredients)) return 'muffin';
  return 'savory';
}

export const BAKED_TYPES = new Set(['cake', 'cookie', 'bread', 'pizza', 'pastry', 'muffin', 'pancake']);

export const TYPE_LABELS = {
  cake: 'Cake', cookie: 'Cookies & bars', bread: 'Yeast bread', pizza: 'Pizza',
  pastry: 'Pie & pastry', muffin: 'Muffins & quick bread', pancake: 'Pancakes & batter', savory: 'Cooking',
};

/** Returns one record per ingredient line. */
export function analyzeIngredients(recipe) {
  const type = detectRecipeType(recipe);
  return recipe.ingredients.map((line, index) => {
    const base = { index, line, status: 'safe', ruleId: null, why: '', match: null, alternatives: [] };
    const masked = maskPurpose(maskSafe(line));
    // The ingredient itself decides. A word found only in a bracketed note is
    // still worth a look, but is never stated as fact.
    const main = findRule(maskNotes(masked));
    const found = main || findRule(masked);
    if (!found) return base;
    const { rule, match: m } = found;
    const text = line.slice(m.index, m.index + m[0].length);
    // In non-baked dishes flour is a thickener or coating, so offer different swaps.
    const asThickener = rule.thickener && !BAKED_TYPES.has(type);
    return {
      ...base,
      status: main ? rule.status : 'check',
      ruleId: rule.id,
      why: main ? rule.why : `A note on this line mentions “${text}”. Check whether it applies.`,
      match: { start: m.index, end: m.index + m[0].length, text },
      alternatives: asThickener ? rule.thickener : rule.alternatives,
      isFlour: Boolean(main) && FLOUR_RULE_IDS.has(rule.id),
      quantity: parseQuantity(line),
    };
  });
}
