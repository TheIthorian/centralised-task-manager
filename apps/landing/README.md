# @ctm/landing

Astro landing / marketing page. Statically generated. Deployed independently from the main app.

## Structure

- `src/copy.json` holds all the text on the page. Components never contain copy.
- `src/links.ts` holds the addresses of the app and the docs.
- `PlannerDemo` and `WindowDemo` are React islands. Everything else renders to static HTML.

Public copy only claims what the product does today. It does not mention sending changes back to a
source.

## Stack

- Astro
- Tailwind CSS
- React (islands for interactive components)

## Commands

```bash
pnpm --filter @ctm/landing dev      # Astro dev server
pnpm --filter @ctm/landing build    # static build → dist/
pnpm --filter @ctm/landing preview  # preview production build
```
