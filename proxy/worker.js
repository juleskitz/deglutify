// Optional relay for the web version (Cloudflare Worker). The native apps don't
// need it. Set ALLOWED_ORIGIN to your GitHub Pages origin.

const MAX_BYTES = 3_000_000;

export default {
  async fetch(request, env) {
    const origin = request.headers.get('Origin') || '';
    const cors = { 'Access-Control-Allow-Origin': env.ALLOWED_ORIGIN, Vary: 'Origin' };
    const fail = (status, message) => new Response(message, { status, headers: cors });

    if (!env.ALLOWED_ORIGIN || origin !== env.ALLOWED_ORIGIN) return fail(403, 'Origin not allowed');
    if (request.method !== 'GET') return fail(405, 'GET only');

    let target;
    try {
      target = new URL(new URL(request.url).searchParams.get('url'));
    } catch {
      return fail(400, 'Bad url');
    }
    if (!/^https?:$/.test(target.protocol)) return fail(400, 'Bad url');

    const upstream = await fetch(target, {
      headers: { 'User-Agent': 'DeglutifyBot/0.1 (recipe reader)', Accept: 'text/html' },
    });
    if (!(upstream.headers.get('Content-Type') || '').includes('text/html')) return fail(415, 'Not a web page');
    const body = await upstream.text();
    if (body.length > MAX_BYTES) return fail(413, 'Page too large');

    // Returned as plain text so a fetched page can never run as HTML here.
    return new Response(body, {
      status: upstream.status,
      headers: { ...cors, 'Content-Type': 'text/plain; charset=utf-8', 'X-Content-Type-Options': 'nosniff' },
    });
  },
};
