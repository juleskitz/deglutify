// The gluten knowledge base: what contains gluten, what to swap it with, and
// what else in the recipe each swap affects. This is the file to edit when
// adding ingredients or tuning culinary advice.
//
// Rule:        { id, status, pattern, why, alternatives[] }
//   status     'contains' = has gluten; 'check' = depends on the brand
//   pattern    matched against the ingredient line (and used to rewrite steps)
// Alternative: { id, label, name, ratio?, recommended?, note?, effects[] }
//   name       text that replaces the matched words in the ingredient line
//              ({match} = the matched words themselves)
//   ratio      multiplier applied to the quantity (default 1)
//   effects    ids understood by adapt.js

const alt = (id, label, name, extra = {}) => ({ id, label, name, effects: [], ...extra });

const verify = () =>
  alt('certified', 'Certified gluten-free {match}', 'certified gluten-free {match}', {
    recommended: true,
    note: 'Check the label for a gluten-free claim.',
    effects: ['label-check'],
  });

const FLOUR_ALTERNATIVES = [
  alt('blend-gum', '1:1 gluten-free blend (has xanthan gum)', '1:1 gluten-free flour blend (with xanthan gum)', {
    recommended: true,
    note: 'Easiest swap. Cup-for-cup.',
    effects: ['rest', 'bake-longer', 'spoon-flour'],
  }),
  alt('blend', 'Gluten-free all-purpose blend (no gum)', 'gluten-free all-purpose flour blend', {
    note: 'You will need to add a binder.',
    effects: ['binder', 'rest', 'bake-longer', 'extra-liquid', 'spoon-flour'],
  }),
  alt('almond', 'Almond flour', 'blanched almond flour', {
    note: 'Richer and more tender. Best in cookies and dense cakes, not yeast bread.',
    effects: ['binder', 'extra-egg', 'lower-temp', 'bake-longer'],
  }),
  alt('oat', 'Certified gluten-free oat flour', 'certified gluten-free oat flour', {
    note: 'Soft, mild flavor. About 1⅓ cups per cup of wheat flour.',
    ratio: 4 / 3,
    effects: ['binder', 'rest', 'label-check'],
  }),
];

const THICKENER_ALTERNATIVES = [
  alt('cornstarch', 'Cornstarch', 'cornstarch', {
    recommended: true,
    ratio: 0.5,
    note: 'Use half as much. Mix with cold liquid first.',
    effects: ['slurry'],
  }),
  alt('rice', 'White rice flour', 'white rice flour', { note: 'Good for roux and dredging.', effects: ['simmer-longer'] }),
  alt('blend-gum', '1:1 gluten-free blend', '1:1 gluten-free flour blend'),
];

export const FLOUR_RULE_IDS = new Set(['wheat-flour', 'self-rising', 'flour']);

// Checked in order; more specific rules come first so they win over generic ones.
export const RULES = [
  {
    id: 'self-rising', status: 'contains', pattern: /\bself[- ]ris(?:ing|en) (?:wheat )?flour\b/i,
    why: 'Self-rising flour is wheat flour with leavening.',
    alternatives: [
      alt('blend-leaven', '1:1 gluten-free blend + leavening', '1:1 gluten-free flour blend', {
        recommended: true, effects: ['leavening', 'rest', 'bake-longer'],
      }),
      alt('self-rising-gf', 'Gluten-free self-rising flour', 'gluten-free self-rising flour', { effects: ['rest', 'bake-longer'] }),
    ],
  },
  {
    id: 'vital-gluten', status: 'contains', pattern: /\b(?:vital )?wheat gluten\b/i,
    why: 'This is pure gluten.',
    alternatives: [
      alt('psyllium', 'Psyllium husk powder', 'psyllium husk powder', { recommended: true, note: 'Gives dough some stretch.', effects: ['extra-liquid'] }),
      alt('omit', 'Leave it out', ''),
    ],
  },
  {
    id: 'seitan', status: 'contains', pattern: /\bseitan\b/i, why: 'Seitan is made of wheat gluten.',
    alternatives: [alt('tofu', 'Extra-firm tofu', 'extra-firm tofu', { recommended: true }), alt('mushroom', 'King oyster mushrooms', 'king oyster mushrooms')],
  },
  {
    id: 'wheat-flour', status: 'contains',
    pattern: /\b(?:(?:unbleached |bleached )?(?:all[- ]purpose|plain|bread|cake|pastry|strong(?: white)?|whole[- ]wheat|wholemeal|wheat|white|spelt|rye|barley|durum|einkorn|kamut|(?:tipo )?["']?00["']?) )+flour\b|\bsemolina(?: flour)?\b/i,
    why: 'Wheat (and rye, barley, spelt) flours contain gluten.',
    alternatives: FLOUR_ALTERNATIVES,
    thickener: THICKENER_ALTERNATIVES,
  },
  {
    id: 'soy-sauce', status: 'contains', pattern: /\b(?:(?:light|dark|low[- ]sodium|reduced[- ]sodium) )*(?:soy sauce|shoyu)\b/i,
    why: 'Most soy sauce is brewed with wheat.',
    alternatives: [
      alt('tamari', 'Gluten-free tamari', 'gluten-free tamari', { recommended: true, effects: ['label-check'] }),
      alt('aminos', 'Coconut aminos', 'coconut aminos', { note: 'Sweeter and less salty.', effects: ['season'] }),
    ],
  },
  {
    id: 'asian-sauce', status: 'check', pattern: /\b(?:teriyaki|hoisin|oyster|black bean) sauce\b/i,
    why: 'Often thickened with wheat or made with wheat soy sauce.',
    alternatives: [verify()],
  },
  { id: 'tamari', status: 'check', pattern: /\btamari\b/i, why: 'Some tamari contains wheat.', alternatives: [verify()] },
  {
    id: 'egg-noodles', status: 'contains', pattern: /\begg noodles?\b/i, why: 'Made with wheat flour.',
    alternatives: [alt('gf', 'Gluten-free egg noodles', 'gluten-free egg noodles', { recommended: true, effects: ['pasta'] })],
  },
  {
    id: 'asian-noodles', status: 'contains', pattern: /\b(?:ramen|udon|lo mein|chow mein|soba)(?: noodles?)?\b/i,
    why: 'Usually wheat-based (many soba noodles are part wheat).',
    alternatives: [
      alt('rice', 'Rice noodles', 'rice noodles', { recommended: true, effects: ['pasta'] }),
      alt('buckwheat', '100% buckwheat soba', '100% buckwheat soba noodles', { effects: ['pasta', 'label-check'] }),
    ],
  },
  {
    id: 'couscous', status: 'contains', pattern: /\b(?:pearl |israeli )?couscous\b/i, why: 'Couscous is wheat.',
    alternatives: [alt('quinoa', 'Quinoa', 'quinoa', { recommended: true, effects: ['grain-time'] }), alt('cauliflower', 'Cauliflower rice', 'cauliflower rice', { effects: ['grain-time'] })],
  },
  {
    id: 'grains', status: 'contains', pattern: /\b(?:(?:pearl(?:ed)? )?barley|farro|bulgur(?: wheat)?|spelt|rye berries|wheat ?berries|freekeh|triticale)\b/i,
    why: 'These grains contain gluten.',
    alternatives: [
      alt('rice', 'Brown rice', 'brown rice', { recommended: true, effects: ['grain-time'] }),
      alt('quinoa', 'Quinoa', 'quinoa', { effects: ['grain-time'] }),
      alt('sorghum', 'Sorghum', 'whole-grain sorghum', { effects: ['grain-time'] }),
    ],
  },
  {
    id: 'orzo', status: 'contains', pattern: /\borzo\b/i, why: 'Orzo is wheat pasta.',
    alternatives: [alt('gf', 'Gluten-free orzo', 'gluten-free orzo', { recommended: true, effects: ['pasta'] }), alt('rice', 'Arborio rice', 'arborio rice', { effects: ['grain-time'] })],
  },
  {
    id: 'gnocchi', status: 'contains', pattern: /\bgnocchi\b/i, why: 'Usually made with wheat flour.',
    alternatives: [alt('gf', 'Gluten-free gnocchi', 'gluten-free gnocchi', { recommended: true, effects: ['pasta'] })],
  },
  {
    id: 'pasta', status: 'contains',
    pattern: /\b(?:spaghetti(?! squash)|linguine|fettuccine|penne|rigatoni|fusilli|rotini|farfalle|macaroni|tagliatelle|pappardelle|bucatini|orecchiette|lasagn[ae](?: noodles| sheets)?|vermicelli|angel hair|pasta(?! sauce| water)|noodles)\b/i,
    why: 'Standard pasta is made from wheat.',
    alternatives: [
      alt('gf', 'Gluten-free pasta', 'gluten-free pasta', { recommended: true, effects: ['pasta'] }),
      alt('rice', 'Rice noodles', 'rice noodles', { effects: ['pasta'] }),
      alt('zoodles', 'Zucchini noodles', 'zucchini noodles', { note: 'Cooks in 2–3 minutes.', effects: ['zoodles'] }),
    ],
  },
  {
    id: 'breadcrumbs', status: 'contains', pattern: /\b(?:(?:panko|italian[- ]style|italian|seasoned|plain|dried|fresh) )*(?:bread ?crumbs?|panko)\b/i,
    why: 'Breadcrumbs are made from wheat bread.',
    alternatives: [
      alt('gf', 'Gluten-free breadcrumbs', 'gluten-free breadcrumbs', { recommended: true, effects: ['watch-browning'] }),
      alt('almond', 'Almond flour', 'almond flour', { effects: ['watch-browning'] }),
      alt('oats', 'Certified gluten-free oats', 'certified gluten-free quick oats', { effects: ['label-check'] }),
    ],
  },
  {
    id: 'tortillas', status: 'contains', pattern: /\b(?:flour tortillas?|lavash|pitas?(?: bread)?|naan|flatbreads?)\b/i,
    why: 'Made with wheat flour.',
    alternatives: [
      alt('corn', 'Corn tortillas', 'corn tortillas', { recommended: true, effects: ['warm-bread', 'label-check'] }),
      alt('gf', 'Gluten-free flatbread or wraps', 'gluten-free wraps', { effects: ['warm-bread'] }),
    ],
  },
  {
    id: 'pastry', status: 'contains', pattern: /\b(?:puff pastry|phyllo(?: dough)?|filo(?: pastry| dough)?|pie (?:crusts?|dough|shells?)|pizza (?:dough|crusts?)|crescent rolls?|biscuit dough|wonton wrappers?|dumpling wrappers?|egg roll wrappers?|spring roll wrappers?)\b/i,
    why: 'Store-bought doughs and wrappers are usually wheat-based.',
    alternatives: [
      alt('gf', 'Gluten-free version', 'gluten-free {match}', { recommended: true, effects: ['watch-browning'] }),
      alt('rice-paper', 'Rice paper (for wrappers)', 'rice paper wrappers'),
    ],
  },
  {
    id: 'bread', status: 'contains',
    pattern: /\b(?:(?:sandwich|crusty|sourdough|french|italian|white|whole[- ]wheat|rye|brioche|challah|stale) )*(?:bread(?! flour| ?crumbs)|baguette|brioche|challah|ciabatta|croutons?|(?:hamburger |hot dog |slider )?buns?|dinner rolls?|bagels?|english muffins?)\b/i,
    why: 'Wheat bread products contain gluten.',
    alternatives: [alt('gf', 'Gluten-free bread', 'gluten-free bread', { recommended: true, effects: ['toast-bread'] })],
  },
  {
    id: 'crackers', status: 'contains', pattern: /\b(?:graham crackers?(?: crumbs?)?|(?:saltine|ritz|butter )?crackers?|oreos?|(?:chocolate )?(?:sandwich |wafer )cookies?|ladyfingers|pretzels?)\b/i,
    why: 'Made with wheat flour.',
    alternatives: [alt('gf', 'Gluten-free version', 'gluten-free {match}', { recommended: true })],
  },
  {
    id: 'beer', status: 'contains', pattern: /\b(?:(?:dark|light|pale|brown) )?(?:beer|ale|lager|stout)\b(?! vinegar)/i,
    why: 'Beer is brewed from barley or wheat.',
    alternatives: [
      alt('gf', 'Gluten-free beer', 'gluten-free beer', { recommended: true }),
      alt('broth', 'Gluten-free broth', 'gluten-free broth', { effects: ['label-check'] }),
      alt('cider', 'Dry hard cider', 'dry hard cider'),
    ],
  },
  {
    id: 'malt', status: 'contains', pattern: /\bmalt(?:ed)?(?: vinegar| extract| syrup| powder| milk powder)\b/i,
    why: 'Malt comes from barley.',
    alternatives: [
      alt('swap', 'Cider vinegar or maple syrup', 'apple cider vinegar', { note: 'For vinegar. For malt syrup, write your own: maple syrup.', recommended: true }),
      alt('maple', 'Maple syrup', 'maple syrup'),
    ],
  },
  {
    id: 'wheat-other', status: 'contains', pattern: /\bwheat (?:germ|bran)\b/i, why: 'Part of the wheat kernel.',
    alternatives: [alt('flax', 'Ground flaxseed', 'ground flaxseed', { recommended: true })],
  },
  {
    id: 'cream-soup', status: 'contains', pattern: /\bcream of \w+ soup\b/i, why: 'Canned cream soups are usually thickened with wheat.',
    alternatives: [alt('gf', 'Gluten-free cream soup', 'gluten-free cream soup', { recommended: true, effects: ['label-check'] })],
  },
  {
    id: 'flour', status: 'contains', pattern: /\bflour\b(?! tortillas?)/i,
    why: '“Flour” in a recipe almost always means wheat flour.',
    alternatives: FLOUR_ALTERNATIVES,
    thickener: THICKENER_ALTERNATIVES,
  },
  {
    id: 'oats', status: 'check', pattern: /\b(?:(?:old[- ]fashioned|rolled|quick(?:[- ]cooking)?|steel[- ]cut) )*(?:oats|oat flour|oatmeal)\b/i,
    why: 'Oats are usually cross-contaminated with wheat.',
    alternatives: [verify()],
  },
  { id: 'broth', status: 'check', pattern: /\b(?:(?:chicken|beef|vegetable|bone) )?(?:broth|stock|bouillon(?: cubes?)?)\b/i, why: 'Some brands add wheat or barley.', alternatives: [verify()] },
  { id: 'baking-powder', status: 'check', pattern: /\bbaking powder\b/i, why: 'A few brands use wheat starch.', alternatives: [verify()] },
  {
    id: 'worcestershire', status: 'check', pattern: /\bworcestershire(?: sauce)?\b/i, why: 'Some brands use malt vinegar.',
    alternatives: [verify()],
  },
  {
    id: 'processed-meat', status: 'check', pattern: /\b(?:sausages?|hot dogs?|meatballs|imitation crab|salami|deli meat)\b/i,
    why: 'May contain wheat fillers.', alternatives: [verify()],
  },
  {
    id: 'seasoning', status: 'check', pattern: /\b(?:(?:taco|ranch|onion soup|gravy|curry) (?:seasoning|mix|powder|paste)|seasoning (?:mix|blend|packet))\b/i,
    why: 'Blends can include wheat as a filler.', alternatives: [verify()],
  },
  {
    id: 'mixins', status: 'check', pattern: /\b(?:chocolate chips|sprinkles|licorice|candy bars?|marshmallows)\b/i,
    why: 'Some brands contain wheat or barley malt.', alternatives: [verify()],
  },
  { id: 'yeast', status: 'check', pattern: /\b(?:brewer'?s yeast)\b/i, why: 'Brewer’s yeast comes from beer making.', alternatives: [verify()] },
];

// Words that look like gluten but are not. They are masked before matching.
export const SAFE_PATTERNS = [
  /\b(?:certified )?gluten[- ]free\b[^,;()]*/gi,
  /\b(?:almond|coconut|rice|white rice|brown rice|sweet rice|glutinous rice|corn|tapioca|potato|chickpea|gram|buckwheat|sorghum|teff|millet|cassava|arrowroot|soy|quinoa|hazelnut|amaranth)[- ]flour(?! tortillas?)\b/gi,
  /\b(?:rice|glass|cellophane|zucchini|shirataki|sweet potato|mung bean|kelp) (?:noodles?|pasta|vermicelli)\b/gi,
  /\b(?:corn tortillas?|rice paper(?: wrappers?)?|ginger beer|root beer)\b/gi,
];
