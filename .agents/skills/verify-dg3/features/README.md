# `dg3` Verification Features

Feature-scoped verification specs and exploratory charters for `oldwinter/dg3`.

| Feature | Deterministic E2E Spec | Tag | Focus |
| --- | --- | --- | --- |
| [Navigation & Canvas](navigation-and-canvas.md) | `tests/e2e/smoke.e2e.ts`, `tests/e2e/navigation.e2e.ts` | `smoke`, `navigation` | Homepage boot, 404 fallback, SPA internal links, breadcrumbs, Explorer sidebar, Table of Contents, and 19 Canvas pages |
| [Search](search.md) | `tests/e2e/search.e2e.ts` | `search` | FlexSearch modal open/close, zh-CN & English queries, result navigation, empty-state heading & live-region status |
| [Theme & Reading](theme-and-reading.md) | `tests/e2e/theme-and-reading.e2e.ts` | `ui` | Dark/light mode persistence, 10 local `theme-switcher` presets, reader mode persistence, reading comfort tools |

## Running a Single Feature

```powershell
npx --no-install e2e run --tag smoke --strict-cache
npx --no-install e2e run --tag navigation --strict-cache
npx --no-install e2e run --tag search --strict-cache
npx --no-install e2e run --tag ui --strict-cache
```

## Running an Exploratory Charter Locally

Ensure `public/` is built (`node scripts/build-garden.mjs`) and `agy` is signed in on `PATH`, then run:

```powershell
npm run test:e2e:explore -- "<charter from feature file>" --max-steps 6 --output .e2e/bugbash/<slug> --reporter list,markdown
```
