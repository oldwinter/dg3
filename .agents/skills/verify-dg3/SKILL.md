---
name: verify-dg3
description: Verify the built oldwinter/dg3 Quartz v5 digital garden with e2e-inc/e2e — build/serve the site, run zero-model deterministic browser tests, collect failure traces, and run optional local Antigravity ACP exploration charters.
---

# Verify `oldwinter/dg3`

Use this skill to verify `oldwinter/dg3` (Quartz v5 digital garden, zh-CN + English notes, 19 allowlisted Obsidian Canvas pages) in a real Chromium browser with `e2e@0.26.1`, `@e2e-dev/web@0.17.2`, and `@e2e-dev/acp@0.1.5`.

## Read first

- **Site entry & build pipeline**:
  - `quartz.config.yaml` defines site title (`🌱 oldwinterの数字花园`), locale (`zh-CN`), SPA routing (`enableSPA: true`), plugins (Search, Darkmode, local `theme-switcher`, ReaderMode, Explorer, TableOfContents, CanvasPage, Graph, Giscus comments), and `ignorePatterns`.
  - `scripts/build-garden.mjs` runs `scripts/prepublish-guard.mjs` (`checkSource`), stages `content/` with `AboutTheGarden.md` mapped to `index.md`, builds static HTML into `public/` via `quartz/bootstrap-cli.mjs`, and degrades unresolved wikilinks via `scripts/degrade-unresolved-links.mjs`.
  - Output validation: `npm run guard:output` verifies `public/index.html`, `public/static/contentIndex.json`, 19 allowlisted `.canvas.html` pages, and zero dead/broken internal links.
- **E2E architecture**:
  - `e2e.config.ts` declares one Chromium desktop target (`1440x900`) pointing at `http://127.0.0.1:0` (ephemeral free port) and starts `scripts/serve-e2e.mjs --port {port}` automatically unless `APP_URL` is set.
  - **CI / Default mode**: ZERO model calls, ZERO API keys, ZERO `agy` dependency. All tests in `tests/e2e/*.e2e.ts` use deterministic locators and assertions (`--strict-cache`).
  - **Local Explore / Self-Healing mode**: Set `E2E_ACP=1` (or run `npm run test:e2e:explore`) to wire Antigravity CLI over ACP stdio (`acp({ command: "agy", args: ["acp", "--stdio"], name: "antigravity" })` from `@e2e-dev/acp@0.1.5`). Disabled automatically when `CI` is truthy.
  - **Telemetry**: `e2e@0.26.1` has no `telemetry` config key; opt-out is enforced via `E2E_TELEMETRY_DISABLED=1` in `e2e.config.ts`, `scripts/run-e2e.mjs`, and `.github/workflows/e2e.yml`.
- **Known repo / runtime facts**:
  - `package.json` enforces `"engines": { "node": ">=26", "npm": ">=12" }` with `engine-strict=true` in `.npmrc`. On machines with global `npm < 12`, invoke npm via `npx --yes npm@12.0.2 ...`.
  - `e2e.config.ts` sets `workers: 1` and `cleanupTimeout: 60_000`: one Chromium browser process serves isolated contexts across tests (~4x faster on Windows 11 than 4 parallel WebGL Chromium processes), and the 60s cleanup budget accommodates native Windows 11 `playwright-core@1.65.1` / Chromium 159 `browser.close()` teardown latency (measured up to ~39s on Windows 11 vs <1s on Linux).
  - `quartz.config.yaml` enables `@quartz-community/comments` (`provider: giscus`, `options: {}`), so live requests to `giscus.app` return HTTP 403 and fail CORS against `https://garden.oldwinter.top/static/giscus/light.css`. Tests isolate `fonts.googleapis.com`, `fonts.gstatic.com`, `giscus.app`, and `garden.oldwinter.top` via `stubThirdPartyResources(browser)` in `tests/e2e/helpers.ts` while keeping all local `127.0.0.1` assets and runtime CDN libraries (`d3`, `pixi.js`, `katex`) real.
- **Feature charters**: Read [features/README.md](features/README.md) before running targeted checks or exploratory charters.

## Launch

Build the garden once before running the browser suite so `scripts/serve-e2e.mjs` starts in <1s (if `public/index.html` is absent, `serve-e2e.mjs` builds it automatically, which takes ~4–6 min due to 314 notes + og-image generation):

```powershell
# Install Quartz plugins (once per fresh worktree)
npx --yes npm@12.0.2 run install-plugins

# Build public/ and verify publication output
node scripts/build-garden.mjs
node scripts/prepublish-guard.mjs output
```

Run the self-contained E2E suite (starts and tears down `scripts/serve-e2e.mjs` on an ephemeral `127.0.0.1:0` port):

```powershell
# List discovered tests without launching a browser or server
npx --no-install e2e list

# Run full deterministic suite (zero model calls)
npx --no-install e2e run --strict-cache

# Or via npm scripts (automatically sets E2E_TELEMETRY_DISABLED=1)
npm run test:e2e:list
npm run test:e2e:smoke
npm run test:e2e
```

To verify an already-running preview or deployed URL instead of spawning `scripts/serve-e2e.mjs`, set `APP_URL`:

```powershell
$env:APP_URL = "http://127.0.0.1:4173"
npx --no-install e2e run --strict-cache
```

## Doctor

Check Node, config validity, Chromium availability, and model status before debugging failures:

```powershell
npx --no-install e2e doctor
```

If Chromium is missing or needs Linux system libraries (e.g., on GitHub Actions `ubuntu-latest`):

```bash
npx --no-install e2e-web install chromium --with-deps
```

On Windows 11 local machines:

```powershell
npx --no-install e2e-web install chromium
```

Verify zero-dependency CI behavior locally (PowerShell 5.1):

```powershell
$env:CI = "true"
npx --no-install e2e run --strict-cache
Remove-Item Env:CI
```

## Drive

Follow these repo-specific rules when authoring or updating `tests/e2e/*.e2e.ts`:

1. **Wait for Quartz v5 async hydration (never sleep)**:
   - Use `openHydratedPage(app, browser, path)` from `tests/e2e/helpers.ts`, which waits for `body.theme-light, body.theme-dark` attached (set synchronously by Quartz's `"nav"` handler).
   - Before interacting with Search, wait for `browser.locator(".search-layout .results-container").waitFor({ state: "attached" })` — `@quartz-community/search` indexes all `contentIndex.json` entries asynchronously before attaching its `.search-button` click listener.
   - Before interacting with Explorer links, wait for a hydrated tree item such as `screen.getByRole("link", "Atlas").waitFor()`.
2. **Use real zh-CN accessible names from the rendered DOM**:
   - Search button: `screen.getByRole("button", "搜索")`
   - Search input: `screen.getByPlaceholder("搜索内容...")`
   - Search empty state: `screen.getByRole("heading", "没有找到相关笔记")` and `screen.getByRole("status")`
   - Dark mode button: `screen.getByRole("button", "暗色模式")` (toggles `html[saved-theme]` and `localStorage.theme`)
   - Theme preset combobox: `screen.getByLabel("主题预设")` (toggles `html[data-theme-preset]` and `localStorage.themePreset`)
   - Reader mode button: `screen.getByRole("button", "阅读模式")` (toggles `html[reader-mode]` and `localStorage["reader-mode"]`)
   - Desktop TOC toggle: `screen.getByRole("button", "目录")` (toggles `aria-expanded` on the button)
   - Desktop Explorer toggle: `screen.getByRole("button", "探索")` (toggles `.collapsed` and `aria-expanded` on `.explorer`)
   - Canvas controls: `Zoom in`, `Zoom out`, `Toggle sidebar`
3. **Keep tests strict and isolated**:
   - One top-level `describe` per feature file, one behavior per test, arrange -> act -> assert with every `expect` at the end.
   - Every test must pass standalone via `npx --no-install e2e run tests/e2e/<file>.e2e.ts:<line>` twice in a row.

## Evidence

- Run summary JSON: `.e2e/report.json`
- Per-test failure trace (steps, app console/network log, accessibility tree, and failure screenshot): `.e2e/results/<test-slug>/trace.md` and `.e2e/results/<test-slug>/attempt-1/screenshots/001-failure.png`
- Server startup/runtime logs: `.e2e/logs/app.log`
- Capture a video for a flaky or visual defect:

```powershell
npx --no-install e2e run tests/e2e/smoke.e2e.ts --trace on --video on
```

## Explore / bug bash

Use Antigravity ACP locally (`agy acp --stdio`) for exploratory QA against the built static site. Never run `explore` in CI or with `CI=true`.

```powershell
# Default exploration via npm script (automatically sets E2E_ACP=1 and E2E_TELEMETRY_DISABLED=1)
npm run test:e2e:explore -- "Starting at /, verify homepage navigation, search modal, and Canvas gallery links for broken UI or console errors" --max-steps 6

# Or invoke e2e directly with E2E_ACP=1 and a dedicated output directory
$env:E2E_ACP = "1"
$env:E2E_TELEMETRY_DISABLED = "1"
npx --no-install e2e explore "Starting at /🍀-花园导览/🖼️-精选知识画布画廊, inspect Canvas navigation and controls" --output .e2e/bugbash/canvas --max-steps 6 --reporter list,markdown
Remove-Item Env:E2E_ACP
```

- Pick charters from [features/README.md](features/README.md) (one area, one posture per run).
- Triage every explorer finding against `.e2e/bugbash/<slug>/results/` screenshots and source code before filing or claiming a bug.
- Remember third-party Giscus (`options: {}`) is unconfigured in `quartz.config.yaml` and is a known config gap rather than a new regression unless comments were explicitly changed.

## Cleanup

- `e2e run` and `e2e explore` automatically terminate `scripts/serve-e2e.mjs` on exit or interruption. If you started `node scripts/serve-e2e.mjs` manually in another shell, stop it with Ctrl-C.
- `.gitignore` excludes `.e2e/results/`, `.e2e/logs/`, `.e2e/bugbash/`, `.e2e/proof/`, `.e2e/sessions/`, `.e2e/videos/`, and `.e2e/report*.json` / `junit.xml` / `summary.md` / `timings.json`.
- `.e2e/cache/` is intentionally NOT gitignored so verified YAML/JSON replay caches for any future `agent.act` tests can be committed for `--strict-cache` CI runs.
- Verify `git status` is clean of scratch artifacts before committing.
