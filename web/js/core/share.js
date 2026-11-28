// Sharing without a server: the finished recipe is compressed into the part of
// the link after "#", which browsers do not send to the web host.
//
// Anyone can craft such a link, so everything decoded here is untrusted.

const VERSION = 1;
const MAX_ENCODED = 20_000;
const MAX_BYTES = 100_000;
const MAX_ITEMS = 200;
const MAX_TEXT = 4_000;

/** Only http(s) addresses may ever become clickable links. */
export function webUrl(value) {
  try {
    const url = new URL(value);
    return /^https?:$/.test(url.protocol) ? url.href : null;
  } catch {
    return null;
  }
}

/** The approved recipe only: pending and removed items are left out. */
export function toShared(result, { servings = '', source = '', checks = [] } = {}) {
  return {
    title: result.title,
    servings,
    source: source.trim(),
    ingredients: result.ingredients
      .filter((i) => !i.removed && !i.pending)
      .map((i) => ({ text: i.text, changed: !!i.changed, was: i.was || '' })),
    steps: result.steps
      .filter((s) => !s.pending)
      .map((s) => s.segments.map(({ text, changed }) => ({ text, changed: !!changed }))),
    gluten: result.unresolved.map((i) => i.line),
    checks,
  };
}

// Compact wire form: plain strings are unchanged text, arrays mark changes.
const pack = (r) => ({
  v: VERSION,
  t: r.title,
  y: r.servings,
  u: r.source,
  i: r.ingredients.map((i) => (i.changed ? [i.text, i.was] : i.text)),
  s: r.steps.map((step) => step.map((p) => (p.changed ? [p.text] : p.text))),
  g: r.gluten,
  c: r.checks,
});

function unpack(data) {
  const fail = () => { throw new Error('Bad shared recipe'); };
  const text = (v) => (typeof v === 'string' && v.length <= MAX_TEXT ? v : fail());
  const list = (v) => (Array.isArray(v) && v.length <= MAX_ITEMS ? v : fail());
  if (data?.v !== VERSION) fail();
  return {
    title: text(data.t),
    servings: text(data.y),
    source: text(data.u),
    ingredients: list(data.i).map((i) => (Array.isArray(i)
      ? { text: text(i[0]), changed: true, was: text(i[1]) }
      : { text: text(i), changed: false, was: '' })),
    steps: list(data.s).map((step) => list(step).map((p) => (Array.isArray(p)
      ? { text: text(p[0]), changed: true }
      : { text: text(p), changed: false }))),
    gluten: list(data.g).map(text),
    checks: list(data.c).map(text),
  };
}

async function pipe(bytes, transform, limit) {
  const reader = new Blob([bytes]).stream().pipeThrough(transform).getReader();
  const chunks = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > limit) {
      await reader.cancel();
      throw new Error('Shared recipe is too large');
    }
    chunks.push(value);
  }
  return new Uint8Array(await new Blob(chunks).arrayBuffer());
}

export async function encodeShared(shared) {
  const json = new TextEncoder().encode(JSON.stringify(pack(shared)));
  if (json.length > MAX_BYTES) throw new Error('Recipe is too long for a link');
  const bytes = await pipe(json, new CompressionStream('deflate-raw'), MAX_BYTES);
  let binary = '';
  for (const b of bytes) binary += String.fromCharCode(b);
  const encoded = btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  if (encoded.length > MAX_ENCODED) throw new Error('Recipe is too long for a link');
  return encoded;
}

export async function decodeShared(encoded) {
  if (encoded.length > MAX_ENCODED) throw new Error('Shared recipe is too large');
  const binary = atob(encoded.replace(/-/g, '+').replace(/_/g, '/'));
  const bytes = Uint8Array.from(binary, (c) => c.charCodeAt(0));
  const json = await pipe(bytes, new DecompressionStream('deflate-raw'), MAX_BYTES);
  return unpack(JSON.parse(new TextDecoder().decode(json)));
}

export function sharedToText(r) {
  const lines = [r.title];
  if (r.servings) lines.push(r.servings);
  // Safety notes go first so a recipient can't miss them.
  if (r.gluten.length) lines.push('', `WARNING: still contains gluten: ${r.gluten.join('; ')}`);
  if (r.checks.length) lines.push('', `Check the label: ${r.checks.join('; ')}`);
  lines.push('', 'INGREDIENTS', ...r.ingredients.map((i) => `- ${i.text}`));
  if (r.steps.length) {
    lines.push('', 'INSTRUCTIONS', ...r.steps.map((s, n) => `${n + 1}. ${s.map((p) => p.text).join('')}`));
  }
  if (r.source) lines.push('', `Source: ${r.source}`);
  lines.push('', 'Adapted with Deglutify. Always check product labels.');
  return lines.join('\n');
}
