import test from 'node:test';
import assert from 'node:assert/strict';

import { parseQuantity, formatNumber } from '../web/js/core/quantity.js';
import { analyzeIngredients, detectRecipeType } from '../web/js/core/detect.js';
import { buildRecipe, deriveAdjustments, recipeToText, recommendedSelections } from '../web/js/core/adapt.js';
import { extractFromHtml, extractFromText } from '../web/js/core/extract.js';
import { normalizeUrl } from '../web/js/core/fetch.js';
import { decodeShared, encodeShared, sharedToText, toShared, webUrl } from '../web/js/core/share.js';
import { SAMPLES } from '../web/js/data/samples.js';

const [cookies, noodles, bread] = SAMPLES;
const flags = (...lines) => analyzeIngredients({ title: 'x', ingredients: lines, steps: [] }).map((i) => i.status);
const stepText = (result) => result.steps.map((s) => s.segments.map((p) => p.text).join('')).join('\n');

function adapt(recipe, selections) {
  const analysis = analyzeIngredients(recipe);
  const picks = selections || recommendedSelections(analysis);
  const accepted = new Set(deriveAdjustments(recipe, analysis, picks).filter((a) => a.recommended).map((a) => a.id));
  return buildRecipe(recipe, analysis, picks, accepted);
}

test('parses quantities', () => {
  assert.equal(parseQuantity('2 1/4 cups flour').qty, 2.25);
  assert.equal(parseQuantity('1½ tsp salt').qty, 1.5);
  assert.equal(parseQuantity('250g flour').unit, 'g');
  assert.equal(parseQuantity('2-3 tbsp milk').qtyMax, 3);
  assert.equal(parseQuantity('salt to taste').qty, null);
  assert.equal(formatNumber(2.33), '2 ⅓');
});

test('flags gluten and leaves look-alikes alone', () => {
  assert.deepEqual(
    flags('1 cup flour', '2 tbsp soy sauce', '8 oz penne', '1 cup pearl barley', '4 flour tortillas'),
    Array(5).fill('contains'));
  assert.deepEqual(
    flags('1 cup almond flour', '8 oz rice noodles', '1/2 cup buckwheat flour', '6 corn tortillas',
      '1 cup gluten-free all-purpose flour', '1 spaghetti squash', '2 eggs'),
    Array(7).fill('safe'));
  assert.deepEqual(flags('1 cup rolled oats', '1 cup chicken broth', '1 tsp baking powder'), Array(3).fill('check'));
});

test('guesses the dish type', () => {
  assert.equal(detectRecipeType(cookies), 'cookie');
  assert.equal(detectRecipeType(noodles), 'savory');
  assert.equal(detectRecipeType(bread), 'bread');
});

test('nothing changes until the user picks something', () => {
  const result = adapt(cookies, {});
  assert.deepEqual(result.ingredients.map((i) => i.text), cookies.ingredients);
  assert.equal(stepText(result), cookies.steps.join('\n'));
  assert.equal(result.unresolved.length, 1);
});

test('blend with gum adds no extra xanthan but lengthens the bake', () => {
  const result = adapt(cookies, { 0: 'blend-gum' });
  assert.ok(!result.ingredients.some((i) => /^[^(]*xanthan gum$/.test(i.text)));
  assert.match(stepText(result), /bake for 10 to 13 minutes/);
  assert.match(stepText(result), /Cool on the sheets for 5 minutes/);
});

test('blend without gum adds xanthan scaled to the flour', () => {
  const result = adapt(cookies, { 0: 'blend' });
  assert.ok(result.ingredients.some((i) => i.added && i.text === '½ tsp xanthan gum'));
});

test('almond flour lowers the oven temperature', () => {
  assert.match(stepText(adapt(cookies, { 0: 'almond' })), /to 350°F/);
});

test('ratios rescale the quantity', () => {
  assert.equal(adapt(cookies, { 0: 'oat' }).ingredients[0].text, '3 cups certified gluten-free oat flour');
  assert.equal(adapt(noodles, { 4: 'cornstarch' }).ingredients[4].text, '½ tbsp cornstarch');
});

test('swaps carry into the instructions', () => {
  const text = stepText(adapt(noodles));
  assert.match(text, /Boil the gluten-free pasta/);
  assert.match(text, /gluten-free tamari/);
  assert.doesNotMatch(text, /soy sauce/);
});

test('bread gets structure and handling advice', () => {
  const result = adapt(bread, { 0: 'blend' });
  const all = result.ingredients.map((i) => i.text).join('\n') + stepText(result);
  assert.match(all, /xanthan gum/);
  assert.match(all, /Do not knead/);
  assert.match(all, /dusting/);
});

test('custom substitutes are used verbatim', () => {
  assert.equal(adapt(cookies, { 0: { custom: 'cassava flour' } }).ingredients[0].text, '2 1/4 cups cassava flour');
});

test('extracts only the recipe from a page', () => {
  const html = `<p>My grandma's story…</p><script type="application/ld+json">{"@graph":[{"@type":"Article"},
    {"@type":["Recipe"],"name":"Crepes &amp; Jam","recipeIngredient":["1 cup flour"],
    "recipeInstructions":[{"@type":"HowToSection","itemListElement":[{"@type":"HowToStep","text":"Whisk."}]}]}]}</script>`;
  assert.deepEqual(extractFromHtml(html), { title: 'Crepes & Jam', servings: '', ingredients: ['1 cup flour'], steps: ['Whisk.'] });
  assert.equal(extractFromHtml('<p>no recipe</p>'), null);
});

test('parses pasted text and skips notes', () => {
  const recipe = extractFromText('Toast\n\nIngredients:\n- 2 slices bread\n\nDirections\n1. Toast it.\n\nNotes\nKeeps a day.');
  assert.deepEqual(recipe.ingredients, ['2 slices bread']);
  assert.deepEqual(recipe.steps, ['Toast it.']);
});

test('only accepts web links', () => {
  assert.equal(normalizeUrl('example.com/a'), 'https://example.com/a');
  assert.throws(() => normalizeUrl('javascript:alert(1)'));
});

test('lengthens a bake time described in the following sentence', () => {
  const recipe = { title: 'Yellow Cake', ingredients: ['2 cups all-purpose flour'], steps: ['Bake until set. This should take 30 to 40 minutes.'] };
  assert.match(stepText(adapt(recipe, { 0: 'blend-gum' })), /take 33 to 44 minutes/);
});

test('drops storage tips and promos from page instructions', () => {
  const data = { '@type': 'Recipe', name: 'Cake', recipeIngredient: ['1 egg'],
    recipeInstructions: ['Bake it.', 'Store the cake covered.', 'Storage information: keeps 3 days.', 'Bake it better! Watch.'].map((text) => ({ text })) };
  const html = `<script type="application/ld+json">${JSON.stringify(data)}</script>`;
  assert.deepEqual(extractFromHtml(html).steps, ['Bake it.']);
});

test('a certified swap keeps the ingredient name', () => {
  const result = adapt(cookies, { 8: 'certified' });
  assert.equal(result.ingredients[8].text, '2 cups semisweet certified gluten-free chocolate chips');
  assert.match(stepText(result), /fold in the certified gluten-free chocolate chips/);
});

test('rewrites kneading and second-rise steps for gluten-free dough', () => {
  const text = stepText(adapt(bread, { 0: 'blend-gum' }));
  assert.doesNotMatch(text, /Knead on|rise again for|Rest the batter/);
  assert.match(text, /Do not knead/);
  assert.match(text, /Skip the second rise/);
  assert.match(text, /Shape the dough now[^\n]*Let rise until doubled/);
});

test('places added steps where they are needed', () => {
  const sauce = stepText(adapt(noodles));
  assert.match(sauce, /Do not add the thickener yet/);
  assert.match(sauce, /simmer until thickened\.\nStir the cornstarch[^\n]*\nToss/);
  const dough = stepText(adapt(bread, { 0: 'blend' }));
  assert.ok(dough.indexOf('Whisk the xanthan') < dough.indexOf('Do not knead'));
});

test('finds the real recipe in a whole copied web page', () => {
  // Shaped like a "select all" copy: menus and footers repeat the headings.
  const page = [
    'Allow notifications', 'SKIP TO CONTENT', 'RECIPES', 'INGREDIENTS', 'OCCASIONS', 'CUISINES', 'NEWS', 'VIDEO', 'ABOUT US',
    'Banana Banana Bread', '4.7', '(17,438)', 'Servings:', '12',
    'Banana Bread Ingredients', 'Flour: gives structure.', 'How to Store Banana Bread', 'Keep it covered.',
    'Keep Screen Awake', 'Ingredients', '', '1/2X', '1X', '2X', 'Original recipe (1X) yields 12 servings',
    '2 cups all-purpose flour', '', '½ cup butter', '',
    'Directions', 'Preheat the oven to 350 degrees F.', 'Allrecipes / Abbey Littlejohn', 'Bake for about 60 minutes.', 'Allrecipes / Abbey Littlejohn', 'Enjoy!',
    'Nutrition Facts (per serving)', '231', 'Reviews (13,771)', 'I used 6 bananas.',
    'DINNERS', 'MEALS', 'INGREDIENTS', 'OCCASIONS', 'CUISINES', 'KITCHEN TIPS', 'NEWS', 'FEATURES',
  ].join('\n');
  assert.deepEqual(extractFromText(page), {
    title: 'Banana Banana Bread',
    servings: '12 servings',
    ingredients: ['2 cups all-purpose flour', '½ cup butter'],
    steps: ['Preheat the oven to 350 degrees F.', 'Bake for about 60 minutes.'],
  });
});

test('pending changes are marked but not applied or copied', () => {
  const analysis = analyzeIngredients(cookies);
  const picks = { 0: 'blend' };
  const adjustments = deriveAdjustments(cookies, analysis, picks);
  assert.ok(adjustments.every((a) => a.sources.includes(0)));
  const pending = new Set(adjustments.filter((a) => a.recommended).map((a) => a.id));
  const result = buildRecipe(cookies, analysis, picks, new Set(), pending);
  assert.ok(result.ingredients.some((i) => i.pending && /xanthan/.test(i.text)));
  assert.ok(result.steps.some((s) => s.review.includes('bake-longer')));
  const text = recipeToText(result);
  assert.match(text, /bake for 9 to 11 minutes/);
  assert.doesNotMatch(text, /xanthan|Chill the dough/);
});

test('a share link round-trips the approved recipe and its warnings', async () => {
  const shared = toShared(adapt(cookies, { 0: 'keep' }), { servings: '24', source: ' Grandma ', checks: ['chips'] });
  assert.deepEqual(await decodeShared(await encodeShared(shared)), shared);
  const text = sharedToText(shared);
  assert.ok(text.indexOf('still contains gluten') < text.indexOf('INGREDIENTS'));
  assert.match(text, /Source: Grandma/);
});

test('pending changes are never shared', () => {
  const analysis = analyzeIngredients(cookies);
  const pending = new Set(['xanthan', 'rest', 'bake-longer']);
  const shared = toShared(buildRecipe(cookies, analysis, { 0: 'blend' }, new Set(), pending));
  assert.doesNotMatch(sharedToText(shared), /xanthan gum|Chill the dough|10 to 13/);
});

test('rejects broken, oversized and unsafe shared data', async () => {
  await assert.rejects(decodeShared('not-a-recipe'));
  await assert.rejects(decodeShared('A'.repeat(30000)));
  const { deflateRawSync } = await import('node:zlib');
  const link = (value) => deflateRawSync(value).toString('base64url');
  await assert.rejects(decodeShared(link('x'.repeat(5_000_000)))); // decompression bomb
  await assert.rejects(decodeShared(link(JSON.stringify({ v: 1, t: { evil: true } }))));
  assert.equal(webUrl('javascript:alert(1)'), null);
});

test('removes photo credits between steps, known or not', () => {
  const recipe = extractFromText([
    'Lasagna', 'Ingredients', '12 lasagna noodles', '1/4 tsp salt', '1/4 tsp salt',
    'Directions',
    'Brown the sausage.', 'Dotdash Meredith Food Studios',
    'Boil the noodles.', 'DOTDASH MEREDITH FOOD STUDIOS', 'Photo by Jane Doe',
    'Layer in a dish.', 'Some Other Studio',
    'Repeat layers.', 'Some Other Studio',
    'Repeat layers.', 'Serve with a photo of Meredith.',
  ].join('\n'));
  assert.deepEqual(recipe.steps, [
    'Brown the sausage.', 'Boil the noodles.', 'Layer in a dish.', 'Repeat layers.', 'Repeat layers.', 'Serve with a photo of Meredith.',
  ]);
  assert.equal(recipe.ingredients.length, 3);
});

// Shaped like a blog page copied in full: comments follow with no heading.
const CORNBREAD_PAGE = [
  'Ingredients', '1 cup cornmeal', '1 cup plus 1 tablespoon all-purpose flour', '2 teaspoons baking powder', 'Prevent your screen from going dark',
  'Instructions', 'Preheat the oven to 350°F.', 'Whisk the cornmeal, flour, and baking powder.', 'Bake for 20 to 24 minutes.', 'Serve with honey butter.',
  '60 comments', 'Leave a comment:', 'Pat', '11.21.2026', '5 stars Loved it with gluten free flour.', 'You may like these too...', 'Pita Bread',
].join('\n');

test('stops the method where reader comments begin', () => {
  const recipe = extractFromText(CORNBREAD_PAGE);
  assert.equal(recipe.ingredients.length, 3);
  assert.equal(recipe.steps.length, 4);
  assert.equal(recipe.steps.at(-1), 'Serve with honey butter.');
  for (const marker of ['5 stars Great', '11.21.2026', 'Leave a comment:', 'You may also like']) {
    const cut = extractFromText(`Ingredients\n1 egg\nDirections\nBoil it.\n${marker}\nJunk.`);
    assert.deepEqual(cut.steps, ['Boil it.'], marker);
  }
});

test('treats an untitled cornbread as a batter, not a sauce', () => {
  const recipe = extractFromText(CORNBREAD_PAGE);
  assert.equal(detectRecipeType(recipe), 'muffin');
  const flour = analyzeIngredients(recipe)[1];
  assert.equal(flour.alternatives[0].id, 'blend-gum');
  const result = adapt(recipe);
  assert.doesNotMatch(stepText(result), /cornstarch|thickened/);
});

test('rescales both parts of a "plus" amount', () => {
  const recipe = { title: 'Gravy', ingredients: ['1 cup plus 2 tablespoons all-purpose flour'], steps: ['Stir in the flour and thicken.'] };
  assert.equal(adapt(recipe, { 0: 'cornstarch' }).ingredients[0].text, '½ cup plus 1 tbsp cornstarch');
});

test('a note about what an ingredient is for does not flag it', () => {
  assert.deepEqual(flags(
    'Shredded cheese ((for cheese naan) – Monterey Jack, cheddar, anything that melts (shred yourself) (Note 6))',
    '2 tbsp melted butter, for brushing the naan',
    'Fresh coriander for serving with crusty bread',
  ), ['safe', 'safe', 'safe']);
  assert.deepEqual(flags('4 naan, for serving', '2 cups flour (for the dough)', 'Plain flour, for dusting'),
    ['contains', 'contains', 'contains']);
});

test('gluten mentioned only in a note is flagged to check, not asserted', () => {
  const [item] = analyzeIngredients({ title: 'x', ingredients: ['1/2 cup liquid (water or beer)'], steps: [] });
  assert.equal(item.status, 'check');
  assert.match(item.why, /note on this line mentions .beer/);
});
