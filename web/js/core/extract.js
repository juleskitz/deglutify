// Pulls just the recipe (title, ingredients, steps) out of a web page or pasted
// text. Stories, ads, storage tips and videos are never read.

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', frac12: '½', frac14: '¼', frac34: '¾', deg: '°', ndash: '–', mdash: '—', rsquo: '’', lsquo: '‘', ldquo: '“', rdquo: '”' };

export function cleanText(value) {
  return String(value ?? '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&(#x?[0-9a-f]+|\w+);/gi, (m, code) => {
      if (code[0] !== '#') return ENTITIES[code.toLowerCase()] ?? m;
      const n = code[1].toLowerCase() === 'x' ? parseInt(code.slice(2), 16) : parseInt(code.slice(1), 10);
      return n <= 0x10ffff ? String.fromCodePoint(n) : m;
    })
    .replace(/\s+/g, ' ')
    .trim();
}

function findRecipeNode(node, depth = 0) {
  if (!node || typeof node !== 'object' || depth > 8) return null;
  if (Array.isArray(node)) {
    for (const child of node) {
      const found = findRecipeNode(child, depth + 1);
      if (found) return found;
    }
    return null;
  }
  const types = [].concat(node['@type'] || []);
  if (types.includes('Recipe') && node.recipeIngredient) return node;
  for (const value of Object.values(node)) {
    const found = findRecipeNode(value, depth + 1);
    if (found) return found;
  }
  return null;
}

function flattenSteps(value) {
  if (!value) return [];
  if (typeof value === 'string') {
    return value.split(/\n+|<\/(?:p|li)>|<br\s*\/?>/i).map(cleanText).filter(Boolean);
  }
  if (Array.isArray(value)) return value.flatMap(flattenSteps);
  if (value.itemListElement) return flattenSteps(value.itemListElement);
  return flattenSteps(value.text || value.name);
}

// Some sites list storage tips and promos as "steps".
const FLUFF_STEP = /^(?:storage\b|to store\b|store (?:the |your |any )?(?:cooled |baked )?(?:cakes?|cookies|bread|loaf|leftovers?|muffins|pie|pizza)\b|freezing (?:instructions|tips)|make[- ]ahead|bake it better|watch (?:the|our|how)|looking for\b|nutrition\b|video\b)/i;

/** Reads schema.org Recipe data (JSON-LD), which most recipe sites publish. */
export function extractFromHtml(html) {
  const re = /<script[^>]*type\s*=\s*["']?application\/ld\+json["']?[^>]*>([\s\S]*?)<\/script>/gi;
  let m;
  while ((m = re.exec(html))) {
    let data;
    try {
      // Some sites emit raw newlines inside strings, which JSON.parse rejects.
      data = JSON.parse(m[1].trim().replace(/[\u0000-\u001f]+/g, ' '));
    } catch {
      continue;
    }
    const node = findRecipeNode(data);
    if (!node) continue;
    const recipe = {
      title: cleanText(node.name) || 'Untitled recipe',
      servings: cleanText([].concat(node.recipeYield || []).pop()),
      ingredients: [].concat(node.recipeIngredient).map(cleanText).filter(Boolean),
      steps: flattenSteps(node.recipeInstructions).filter((s) => !FLUFF_STEP.test(s)),
    };
    if (recipe.ingredients.length) return recipe;
  }
  return null;
}

const INGREDIENTS_HEADING = /^(?:ingredients?)\s*:?$/i;
const STEPS_HEADING = /^(?:instructions?|directions?|method|steps|preparation)\s*:?$/i;
const STOP_HEADING = /^(?:notes?|storage|nutrition(?: facts| information)?|tips?|video|equipment|faqs?|reviews?|comments?|you.ll (?:also )?love|more recipes|i made it)\b.{0,30}$/i;
// Signs the recipe is over and comments, related links or footers have begun.
const RECIPE_END = new RegExp([
  '^\\d[\\d,]* comments?$', '^leave a (?:comment|reply|review)\\b', '^add (?:a comment|to preferred sources)\\b',
  '^(?:reader interactions|related (?:recipes|posts)|join the (?:conversation|discussion))\\b',
  '^(?:you may|you might|you.ll) (?:also )?(?:like|love|enjoy)\\b', '^did you (?:make|try) this\\b',
  '^[0-5](?:\\.\\d+)? stars?\\b', '^\\d{1,2}[./]\\d{1,2}[./](?:\\d{2}|\\d{4})$',
  '^(?:copyright\\b|©.*\\ball rights reserved)', '^this site is protected by\\b',
].join('|'), 'i');
const isBoundary = (line) => STOP_HEADING.test(line) || RECIPE_END.test(line);
// Page furniture that sits inside the recipe card on many sites.
const NOISE_LINE = /^(?:\d+(?:\/\d+)?x|original recipe\b.*|.*\byields \d+ servings?|keep screen awake|cook mode.*|prevent your screen from .*|us customary|metric|jump to .*|print|save|rate|share|enjoy!?|[A-Z][\w'’]+ \/ [A-Z][\w'’. -]+)$/i;
// Photo credits sit between steps. Short, and never end like a sentence.
const PHOTO_CREDIT = /^(?!.*[.!?]$)(?=.{0,80}$)(?:.*\b(?:food studios?|dotdash|meredith|getty images|shutterstock)\b|(?:photo(?:graphy)?(?: by|:)|credit:|allrecipes ?\/|©)).*$/i;
const QUANTITY_START = /^(?:\d|[½⅓⅔¼¾⅛⅜⅝⅞]|(?:a|an|one|two|three|pinch|dash|handful|juice|zest) )|\bto taste\b/i;

const stripMarker = (line) =>
  line.replace(/^\s*(?:[-*•▢□☐]\s*|\d{1,2}[.)]\s+|step\s+\d+\s*[:.]?\s*)/i, '').trim();

/** Reads the list under one heading, up to the next heading of any kind. */
function readSection(lines, from) {
  const items = [];
  let i = from;
  for (; i < lines.length; i++) {
    const line = lines[i];
    if (INGREDIENTS_HEADING.test(line) || STEPS_HEADING.test(line) || isBoundary(line)) break;
    const value = stripMarker(line);
    if (!value || NOISE_LINE.test(value) || PHOTO_CREDIT.test(value) || /^(?:step\s*)?\d+$/i.test(value)) continue;
    items.push(value);
  }
  return { items, end: i };
}

// A copied web page has menus and footers that also say "Ingredients", so pick
// the section whose lines look most like ingredients.
function findIngredients(lines) {
  let best = null;
  lines.forEach((line, i) => {
    if (!INGREDIENTS_HEADING.test(line)) return;
    const section = readSection(lines, i + 1);
    const items = section.items.filter((v) => !/:$/.test(v)); // "For the frosting:" subheads
    const score = items.filter((v) => QUANTITY_START.test(v)).length * 2
      + (STEPS_HEADING.test(lines[section.end] || '') ? 1 : 0);
    if (items.length && (!best || score > best.score)) best = { start: i, end: section.end, items, score };
  });
  return best;
}

function findTitle(lines, before) {
  const head = lines.slice(0, before);
  // Short pastes start with the title. Full pages put it just above the rating.
  if (head.length <= 6) return head[0] || '';
  const rating = head.findIndex((l) => /^[0-5]\.\d$|^\(\d[\d,]*\)$|^\d[\d,]* (?:ratings?|reviews?)$|^[0-5](?:\.\d+)? (?:stars )?from [\d,]+ (?:votes?|reviews?|ratings?)$/i.test(l));
  return rating > 0 ? head[rating - 1] : '';
}

// Catches credits we don't know by name: a short line without punctuation that
// keeps reappearing is a caption, not an instruction. (Steps only, because
// ingredient lists can legitimately repeat a line.)
function dropCaptions(steps) {
  const count = new Map();
  for (const s of steps) count.set(s, (count.get(s) || 0) + 1);
  return steps.filter((s) => count.get(s) < 2 || s.length > 60 || /[.!?]$/.test(s));
}

/** Parses pasted text that has "Ingredients" and "Instructions" headings. */
export function extractFromText(text) {
  const lines = String(text)
    .split(/\r?\n/)
    .map((l) => l.replace(/^#+\s*/, '').replace(/\*\*/g, '').trim())
    .filter(Boolean);
  const found = findIngredients(lines);
  if (!found) return null;

  // "For the sauce" style repeats: the method is the first one after the list.
  const stepsAt = lines.findIndex((l, i) => i >= found.end && STEPS_HEADING.test(l));
  const steps = stepsAt < 0 ? [] : dropCaptions(readSection(lines, stepsAt + 1).items);

  const servingsAt = lines.findIndex((l) => /^(?:servings|yield|serves)\s*:/i.test(l));
  const servingsValue = servingsAt < 0 ? '' : lines[servingsAt].replace(/^[^:]*:\s*/, '') || lines[servingsAt + 1] || '';

  return {
    title: findTitle(lines, found.start).slice(0, 120) || 'My recipe',
    servings: /^(?:servings)/i.test(lines[servingsAt] || '') ? `${servingsValue} servings` : servingsValue,
    ingredients: found.items,
    steps,
  };
}
