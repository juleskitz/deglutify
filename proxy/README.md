# Recipe relay (optional)

Replaces the third-party reader with a relay you control. Not deployed or tested yet.

```bash
cd proxy
npx wrangler deploy worker.js --name deglutify-proxy --compatibility-date 2026-11-01 \
  --var ALLOWED_ORIGIN:https://YOUR-USERNAME.github.io
```

Then put the worker URL in `web/js/config.js` as `proxyUrl`.

The origin check stops other websites from using it from a browser, but it is not
authentication (non-browser clients can fake the header). Add rate limiting before
promoting the app widely.
