# Deglutify

Helps people with gluten-related restrictions adapt a recipe. The user chooses every change;
the app never silently "converts" a recipe. See `docs/PRODUCT.md`.

## Commands
- `npm run dev` serves `web/` at http://localhost:5173
- `npm test` runs the core tests (Node's built-in runner, no install needed)

## Layout
- `web/` the whole app; deployed to GitHub Pages and later wrapped by Capacitor
  - `js/core/` pure logic, no DOM (knowledge, detect, adapt, extract, quantity, fetch)
  - `js/ui/` one file per screen
- `tests/`, `proxy/` (optional relay), `mobile/` (store notes), `docs/`

## Rules
- Plain HTML/CSS/ES modules. No framework, build step, or dependency without asking.
- Recipe text is untrusted: render with `h()` text nodes only, never `innerHTML`.
- Nothing changes in a recipe unless the user picked or accepted it.
- One recipe screen: never move the user to another page or jump their scroll position.
- Food safety first: when unsure whether something has gluten, mark it `check`, not `safe`.
- New ingredients or advice go in `js/core/knowledge.js` / `adapt.js`, with a test.
- No storage or accounts in the MVP.
- Don't work around sites that refuse automated reading; offer paste instead.
