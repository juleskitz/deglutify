// How recipe links are fetched on the web. Browsers block pages from reading
// most other sites (CORS), so a relay is needed. See docs/ARCHITECTURE.md.
export const CONFIG = {
  // Address used in shared links. Empty = wherever the app is being served.
  // Set this for the native apps, e.g. 'https://you.github.io/deglutify/'
  publicUrl: '',
  // Your own relay (see proxy/). Example: 'https://deglutify-proxy.you.workers.dev'
  proxyUrl: '',
  // Free third-party reader used when proxyUrl is empty. It sees the links
  // users paste. Set to '' to disable.
  publicReaderUrl: 'https://r.jina.ai/',
};
