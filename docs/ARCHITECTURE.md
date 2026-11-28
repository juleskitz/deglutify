# Architecture

```
link/text -> extract -> { title, ingredients[], steps[] }
          -> detect   -> per-ingredient status + alternatives, dish type
          -> adapt    -> adjustments for the current picks -> final recipe
```

## Decisions
- **No build step.** Same files run locally, on Pages, and inside Capacitor.
- **Rules, not AI.** Detection and advice are a hand-written knowledge base: free, instant,
  offline, predictable, and testable. The limit is coverage. An LLM pass could be added later
  for unknown ingredients and for rewriting steps, but it needs a server to hold the API key.
- **Extraction** uses schema.org `Recipe` JSON-LD, which skips page fluff by construction.
- **Link fetching.** Browsers block cross-site reads (CORS). Order: native HTTP (apps), direct,
  your relay (`proxy/`), else a public reader (r.jina.ai), which sees the links users paste.
  Some publishers refuse automated reading and some show bot checks; users paste text instead.

- **Share links** hold the whole recipe, compressed, after `#` (not sent to the host). No server
  or storage, but links get long (about 400–3,300 characters in testing), can't be edited or
  revoked, and anyone can craft one, so decoding validates size and shape.

## Known limits
- Short share links would need a server that stores recipes.
- Native apps need `CONFIG.publicUrl`; opening links in the installed app needs your own domain.
- English recipes only.
- Culinary amounts (xanthan, time, temperature) are common rules of thumb, not tested in a
  kitchen. Have them reviewed before launch.
- Step rewriting is text matching; unusual phrasing can be missed.
- Each ingredient line gets one flag, so "bread or crackers" lines are handled once.
- Dish type is guessed from the title and ingredients; there is no manual override yet.
- Pages without JSON-LD are not parsed.
