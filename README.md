# Deglutify

Make a recipe gluten-friendly, your way: add a link, choose your swaps, and the rest of the
recipe updates to match.

## Run it
```bash
npm run dev
```
Open http://localhost:5173. (Opening `index.html` directly won't work; ES modules need a server.)

```bash
npm test
```

## Publish to GitHub Pages
1. Create a GitHub repository and push this folder to its `main` branch.
2. In the repository: Settings → Pages → Source → **GitHub Actions**.
3. The workflow in `.github/workflows/pages.yml` tests and deploys `web/`.

## More
- [Product](docs/PRODUCT.md) · [Architecture and limits](docs/ARCHITECTURE.md) · [Roadmap](docs/ROADMAP.md)
- [Mobile apps](mobile/README.md) · [Optional relay](proxy/README.md)

Deglutify is a cooking aid, not medical advice. Always check product labels.
