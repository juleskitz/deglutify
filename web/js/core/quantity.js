// Parsing and formatting of ingredient quantities ("1 1/2 cups", "250g", "2–3 tbsp").

const UNICODE_FRACTIONS = {
  '½': 1 / 2, '⅓': 1 / 3, '⅔': 2 / 3, '¼': 1 / 4, '¾': 3 / 4, '⅕': 1 / 5,
  '⅖': 2 / 5, '⅗': 3 / 5, '⅘': 4 / 5, '⅙': 1 / 6, '⅚': 5 / 6, '⅛': 1 / 8,
  '⅜': 3 / 8, '⅝': 5 / 8, '⅞': 7 / 8,
};

const FRAC = Object.keys(UNICODE_FRACTIONS).join('');
// Order matters: mixed numbers first, then fractions, then decimals.
const NUMBER = `(?:\\d+\\s*(?:and\\s+|&\\s*|-)?\\d+\\s*[/⁄]\\s*\\d+|\\d+\\s*[/⁄]\\s*\\d+|\\d+(?:[.,]\\d+)?\\s*[${FRAC}]?|[${FRAC}])`;

const UNITS = [
  ['cup', /^(?:cups?|c\.)(?![a-z])/i],
  ['tbsp', /^(?:tablespoons?|tbsps?\.?|tbs\.?|T\.)(?![a-z])/i],
  ['tsp', /^(?:teaspoons?|tsps?\.?|t\.)(?![a-z])/i],
  ['kg', /^(?:kilograms?|kg)(?![a-z])/i],
  ['g', /^(?:grams?|g\.?)(?![a-z])/i],
  ['oz', /^(?:ounces?|oz\.?)(?![a-z])/i],
  ['lb', /^(?:pounds?|lbs?\.?)(?![a-z])/i],
  ['ml', /^(?:millilit(?:er|re)s?|ml)(?![a-z])/i],
  ['l', /^(?:lit(?:er|re)s?|l)(?![a-z])/i],
];

// Approximate cups per unit, for flour-like ingredients (1 cup flour ≈ 120 g).
const FLOUR_CUPS = {
  cup: 1, tbsp: 1 / 16, tsp: 1 / 48, g: 1 / 120, kg: 1000 / 120,
  oz: 28.35 / 120, lb: 453.6 / 120, ml: 1 / 240, l: 1000 / 240,
};

export function parseNumber(text) {
  const s = String(text).trim().replace(/⁄/g, '/');
  let m = s.match(/^(\d+)\s*(?:and\s+|&\s*|-)?\s*(\d+)\s*\/\s*(\d+)$/);
  if (m && /[\s&-]|and/.test(s.slice(m[1].length))) return +m[1] + m[2] / m[3];
  m = s.match(/^(\d+)\s*\/\s*(\d+)$/);
  if (m) return m[1] / m[2];
  m = s.match(new RegExp(`^(\\d+(?:[.,]\\d+)?)?\\s*([${FRAC}])?$`));
  if (m && (m[1] || m[2])) {
    const whole = m[1] ? parseFloat(m[1].replace(',', '.')) : 0;
    return whole + (m[2] ? UNICODE_FRACTIONS[m[2]] : 0);
  }
  return NaN;
}

/** Splits a line into { qty, qtyMax, unit, rest, qtyText }. qty is null when absent. */
export function parseQuantity(line) {
  const re = new RegExp(`^\\s*(${NUMBER})(?:\\s*(?:-|–|—|to)\\s*(${NUMBER}))?\\s*`);
  const m = String(line).match(re);
  if (!m) return { qty: null, qtyMax: null, unit: null, rest: String(line).trim(), qtyText: '' };
  let rest = String(line).slice(m[0].length);
  let unit = null;
  let consumed = m[0].length;
  for (const [name, pattern] of UNITS) {
    const u = rest.match(pattern);
    if (u) {
      unit = name;
      consumed += u[0].length;
      rest = rest.slice(u[0].length);
      break;
    }
  }
  return {
    qty: parseNumber(m[1]),
    qtyMax: m[2] ? parseNumber(m[2]) : null,
    unit,
    rest: rest.trim(),
    qtyText: String(line).slice(0, consumed),
  };
}

export function toFlourCups(qty, unit) {
  if (qty == null || Number.isNaN(qty) || !unit || !(unit in FLOUR_CUPS)) return null;
  return qty * FLOUR_CUPS[unit];
}

const NICE = [
  [0, ''], [1 / 8, '⅛'], [1 / 4, '¼'], [1 / 3, '⅓'], [3 / 8, '⅜'], [1 / 2, '½'],
  [5 / 8, '⅝'], [2 / 3, '⅔'], [3 / 4, '¾'], [7 / 8, '⅞'], [1, ''],
];

export function formatNumber(n) {
  if (n >= 20) return String(Math.round(n));
  let whole = Math.floor(n);
  const frac = n - whole;
  let best = NICE[0];
  for (const candidate of NICE) {
    if (Math.abs(candidate[0] - frac) < Math.abs(best[0] - frac)) best = candidate;
  }
  if (best[0] === 1) whole += 1;
  const glyph = best[0] === 1 ? '' : best[1];
  if (!whole && !glyph) return '⅛';
  return `${whole || ''}${whole && glyph ? ' ' : ''}${glyph}`;
}

const UNIT_LABEL = { cup: ['cup', 'cups'], lb: ['lb', 'lb'], l: ['liter', 'liters'] };

export function formatAmount(qty, unit) {
  const label = unit ? (UNIT_LABEL[unit] || [unit, unit])[qty > 1 ? 1 : 0] : '';
  // Metric units read better as decimals than fractions.
  const num = ['g', 'ml'].includes(unit) ? String(Math.round(qty)) : formatNumber(qty);
  return label ? `${num} ${label}` : num;
}

/** Measuring-spoon friendly amount, given a value in teaspoons. */
export function formatTeaspoons(tsp) {
  const rounded = Math.max(0.25, Math.round(tsp * 4) / 4);
  if (rounded >= 3 && Number.isInteger((rounded / 3) * 2)) return formatAmount(rounded / 3, 'tbsp');
  return formatAmount(rounded, 'tsp');
}
