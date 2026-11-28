// Gets the HTML for a recipe link. Order: native app HTTP (no CORS), then
// direct fetch, then your proxy, then the public reader.

import { CONFIG } from '../config.js';
import { extractFromHtml } from './extract.js';

export class ImportError extends Error {}

const PASTE_HINT = 'Open the recipe in your browser, copy it, and use “Paste text” instead.';

export function normalizeUrl(input) {
  const raw = String(input).trim();
  if (!raw) throw new ImportError('Paste a recipe link first.');
  let url;
  try {
    url = new URL(/^[a-z][a-z0-9+.-]*:/i.test(raw) ? raw : `https://${raw}`);
  } catch {
    throw new ImportError('That doesn’t look like a web link.');
  }
  if (!/^https?:$/.test(url.protocol) || !url.hostname.includes('.')) {
    throw new ImportError('That doesn’t look like a web link.');
  }
  return url.href;
}

async function request(url, headers) {
  const res = await fetch(url, { headers, signal: AbortSignal.timeout(25000) });
  return { status: res.status, body: await res.text() };
}

function strategies(url) {
  const list = [];
  const native = globalThis.Capacitor;
  if (native?.isNativePlatform?.() && native.Plugins?.CapacitorHttp) {
    list.push(async () => {
      const res = await native.Plugins.CapacitorHttp.get({ url, responseType: 'text' });
      return { status: res.status, body: String(res.data) };
    });
  } else {
    list.push(() => request(url));
  }
  if (CONFIG.proxyUrl) list.push(() => request(`${CONFIG.proxyUrl}?url=${encodeURIComponent(url)}`));
  else if (CONFIG.publicReaderUrl) list.push(() => request(`${CONFIG.publicReaderUrl}${url}`, { 'X-Return-Format': 'html' }));
  return list;
}

export async function importFromUrl(input) {
  const url = normalizeUrl(input);
  let reachedPage = false;
  for (const attempt of strategies(url)) {
    let res;
    try {
      res = await attempt();
    } catch {
      continue; // blocked by CORS, offline, or timed out
    }
    // A publisher that opted out of automated reading: respect it.
    if (res.status === 451) throw new ImportError(`This publisher doesn’t allow automated reading. ${PASTE_HINT}`);
    if (res.status >= 400) continue;
    const recipe = extractFromHtml(res.body);
    if (recipe) return { ...recipe, sourceUrl: url };
    reachedPage = true;
  }
  throw new ImportError(
    reachedPage
      ? `We opened the page but couldn’t find a recipe on it (some sites show a bot check). ${PASTE_HINT}`
      : `We couldn’t open that link. ${PASTE_HINT}`,
  );
}
