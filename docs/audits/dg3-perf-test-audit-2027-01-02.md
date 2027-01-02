# `oldwinter/dg3` Digital Garden Performance, Reliability & Test-Debt Audit (2027-01-02)

> **Scope & Methodology**: 6-subagent parallel read-only audit across Quartz core config, `local-plugins/`, `external-plugins/`, `scripts/`, `tests/`, frontend CSS/JS critical path, CI/Netlify/security configs, and docs/dead code — followed by main-thread runtime falsification and real `public/` production build measurements on Windows (`Node v26.15.1`, `Quartz v5.0.0`, `314` published notes, `19` allowlisted canvases, `504` content HTML pages + `420` alias redirects). Personal writing under `content/` was never edited or audited.

---

## 1. Executive Summary & Measured `<1s` Page-Load Impact

A cold load of `garden.oldwinter.top/` on `v5` (`80d699c`) previously incurred **65+ subresource requests**, **28 render-blocking `<link rel="stylesheet">` tags**, a **3-hop serial JS waterfall across 30 unminified files**, an **eager 4.27 MB `static/contentIndex.json` fetch inside `<head>`**, **two blocking `cdn.jsdelivr.net` KaTeX assets on all 504 pages despite 0 math pages**, **broken Giscus requests (`data-repo="undefined"`) on 484 pages**, and **zero `Cache-Control` or security headers in `netlify.toml`**.

### Measured Before vs. After (Real Local Production Build `public/`)

| Metric | Baseline (`v5` @ `80d699c`) | After This PR | Delta |
| --- | ---: | ---: | ---: |
| Render-blocking `<link rel="stylesheet">` per page | **28** (26 local + Google Fonts + KaTeX CDN) | **1** (`index-<hash>.css` only) | **-27 (-96.4%)** |
| Local CSS files requested per page | **26** (`index.css` + 23 `component-*.css` + 2 `resource-style-*.css`) | **1** (`index-<hash>.css`) | **-25 (-96.2%)** |
| Local CSS transfer size per page | 105.7 KB raw / 23.8 KB gz / 19.8 KB br | **103.7 KB raw / 18.0 KB gz / 15.4 KB br** | **-24.4% gz / -22.2% br** |
| JS requests on initial page load | **36** (1 `prescript` + 4 `resource-after` + 1 `copy-tex` + 1 `postscript` + 29 `script-*` + 1 `spa`) | **6** (`prescript` + `postscript` + 4 deferred `resource-after`) | **-30 (-83.3%)** |
| Postscript JS waterfall depth | **3 serial hops** (orchestrator → 29 parallel → SPA) | **1 hop** (modulepreloaded single minified bundle) | **-2 serial RTTs** |
| Total JS transfer size per page | 246.7 KB raw / 87.0 KB gz / ~77.0 KB br | **213.9 KB raw / 72.0 KB gz / 60.7 KB br** | **-17.2% gz / -21.2% br** |
| `static/contentIndex.json` size | **4,270.5 KB raw / 619.5 KB gz / 364.4 KB br** | **1,341.5 KB raw / 339.8 KB gz / 250.3 KB br** | **-68.6% raw / -45.1% gz / -31.3% br** |
| `contentIndex.json` fetched during `<head>` parse | **Yes (eager, competes with CSS/LCP)** | **No (lazy Thenable, 0 bytes during `<head>`)** | **Zero `<head>` contention** |
| Google Fonts FCP blocking | Blocking stylesheet + non-CORS `fonts.gstatic.com` preconnect | Async (`media="print"` + `<noscript>`) + CORS preconnect + native CJK system fallback stack | **0ms FCP block (critical in mainland China)** |
| KaTeX CDN (`cdn.jsdelivr.net`) requests | **2 blocking assets on 504/504 pages** (`0` math pages) | **0/504 pages** (auto-enabled per page if `.katex`/`<math>`/`frontmatter.math` exists) | **-100% on non-math pages** |
| Broken Giscus embeds (`data-repo="undefined"`) | **484/504 pages** | **0/504 pages** | **-484 broken third-party loads** |
| Images with `loading="lazy"` | **0 / 84 (0.0%)** | **83 / 84 (98.8%)** | **+83 lazy images** |
| `index.html` / `404.html` raw size | 31.8 KB / 14.5 KB | **28.3 KB / 11.3 KB** | **-11.0% / -22.1%** |
| Total emitted output (`public/`) | 1,505 files / 55.29 MB | **1,450 files / 50.67 MB** | **-55 files / -4.62 MB** |
| `netlify.toml` caching & security headers | **0** `[[headers]]` blocks (`max-age=0` everywhere) | **Immutable 1-year cache on hashed bundles + SWR on `contentIndex.json` + 5 security headers** | **0 conditional 304 RTTs on repeat visits** |
| Self-origin broken links caught & degraded | 8,802 (missed self-origin absolute links) | **8,804** (**+2 real pre-existing broken self-links fixed**) | **Closed mutual blind spot** |

> **Build-time caveat (`#68`)**: `build-garden.mjs` completed in `118.86s` (cold baseline) vs `88.66s` (warm cache after edits). Most of build wall-clock time (~80%+) is Satori + Sharp generating `498` `*-og-image.webp` files; the reduction in emitted CSS/JS files (`-55` files) and stripping `richContent` accounts for only a small fraction of the build-time delta, with warm OS/font caches accounting for the rest.

---

## 2. Severity-Ranked Findings (Code- & Runtime-Verified)

### Critical

| ID | Area | Finding & Exact Location | Status |
| --- | --- | --- | --- |
| **C1** | Hosting / Perf | **Zero HTTP caching headers in `netlify.toml:1-7`**. All 62+ content-hashed JS/CSS bundles and `static/contentIndex.json` defaulted to Netlify's `max-age=0, must-revalidate`, forcing ETag/304 round trips on every repeat visit. | **Fixed in this PR** (`netlify.toml` immutable + SWR rules) |
| **C2** | Hosting / Security | **Zero HTTP security headers in `netlify.toml:1-7`**. Missing `X-Content-Type-Options`, `Referrer-Policy`, `X-Frame-Options`, `Permissions-Policy`, `Strict-Transport-Security`, and CSP. | **Fixed in this PR** (5 baseline headers added; CSP-Report-Only tracked as follow-up) |
| **C3** | Frontend / Perf | **Eager 4.27 MB `contentIndex.json` fetch in `<head>` + 2.92 MB unused `richContent`** (`quartz/components/renderPage.tsx:105-106`). `richContent` accounted for 68.5% of `contentIndex.json` while **0 of 30** client scripts read it; eager `<head>` fetch competed with CSS/LCP. | **Fixed in this PR** (lazy Promise-compatible `fetchData` Thenable + `stripRichContent: true` in `build-garden.mjs` while keeping `index.xml` RSS untouched) |
| **C4** | Frontend / Perf | **Render-blocking Google Fonts (`Noto Sans SC` CJK) + non-CORS `fonts.gstatic.com` preconnect** (`quartz/components/Head.tsx:151-159`, `quartz/util/theme.ts:39-40`). `fonts.googleapis.com` blocks First Paint globally (+150–400ms) and stalls for seconds in mainland China; missing `crossOrigin="anonymous"` prevented TLS reuse on `fonts.gstatic.com`. | **Fixed in this PR** (non-blocking `media="print"` + `<noscript>` + `prescript` activator + CORS preconnect + native CJK system fallback stack) |
| **C5** | Frontend / Perf | **28 render-blocking stylesheets & 30-file 3-hop JS waterfall** (`quartz/plugins/emitters/componentResources.ts:421-549`, `renderPage.tsx:75-115`). 23 unfiltered `component-*.css` files (down to 40 B) + 2 inline CSS files + unconditional `katex.min.css` (0 math pages) + 30 unminified `script-*.js` files blocked FCP/hydration. | **Fixed in this PR** (single consolidated `index-<hash>.css`, single minified `postscript-<hash>.js` with `modulepreload`, conditional per-page KaTeX, `defer` on classic `afterDOMReady` scripts) |
| **C6** | Guards / Reliability | **Mutual blind spot on self-origin absolute/protocol-relative broken links** (`scripts/degrade-unresolved-links.mjs:80-82` + `scripts/check-external-links.mjs:25`). `https://garden.oldwinter.top/missing` and `//garden.oldwinter.top/missing` were treated as external by `degrade-unresolved-links.mjs` and skipped as self-origin by `check-external-links.mjs`. Verified live: closing this caught **2 real pre-existing broken links** in production output (`8,802 → 8,804`). | **Fixed in this PR** (`scripts/degrade-unresolved-links.mjs` + regression test) |
| **C7** | Guards / Reliability | **Single malformed external URL crashed `guard:links`** (`scripts/check-external-links.mjs:22-23`). `new URL(...)` had no `try/catch`, failing the entire Netlify build with zero file/line diagnostics. | **Fixed in this PR** (`scripts/check-external-links.mjs` + regression test) |
| **C8** | Guards / Security | **JSON Canvas 1.0 `node.background` bypassed canvas security scanner** (`scripts/prepublish-guard.mjs:277`). Group `background` paths (e.g. `Spaces/Private/secret.png`) were never checked for forbidden terms, secrets, or asset existence (while single-digit/hex Obsidian preset colors like `"1"` must remain allowed). | **Fixed in this PR** (`scripts/prepublish-guard.mjs` + regression test) |
| **C9** | Guards / Security | **Secret tokens (`sk-`, `ghp_`, `AKIA`, `quotio-local-`) scanned only in `.canvas`, never in `.md`/HTML/JSON** (`scripts/prepublish-guard.mjs:15, 169-187`). Regular Markdown notes and non-canvas HTML do not run `canvasSecretTokens`. | **Follow-up** (audit `content/` notes against token patterns before enabling globally to avoid false positives on educational snippets) |
| **C10** | Plugins / Security | **Raw HTML / XSS & attribute-breakout injection in vendored `external-plugins/obsidian-flavored-markdown`** (`src/transformer.ts:242, 268, 282, 307, 381`; `src/scripts/mermaid.inline.ts:207-211, 222`). Unescaped interpolation into `aria-label`, `data-embed-alias`, broken wikilink text, `==highlight==`, and Mermaid `innerHTML` restore with `securityLevel: "loose"`. | **Follow-up** (evaluate replacing vendored `0.1.0` with upstream npm `@quartz-community/obsidian-flavored-markdown` + escaping patches) |
| **C11** | CLI / Security | **Shell command injection & unvalidated path traversal in `quartz/cli/plugin-git-handlers.js`** (`lines 33, 35, 37, 41, 438, 669, 726, 933, 1196, 1748`). Template interpolation into `execAsync`/`execSync` and `fs.rmSync(path.join(PLUGINS_DIR, name))` without containment checks. | **Follow-up** (upstream Quartz CLI code; replace with `execFile`/`spawnSync` arrays + path containment) |
| **C12** | Plugins / Core | **Scoped npm plugin option overrides & component-only `init()` silently dropped** (`quartz/plugins/loader/gitLoader.ts:1106` vs `config-loader.ts:206, 352-370, 434, 763, 831`). `gitLoader` registers overrides under `"quartz-community__<pkg>"` while `config-loader` reads `"@quartz-community/<pkg>"`, and component-only npm plugins resolve `.quartz/plugins/` instead of `import(gitSpec.name)`. | **Follow-up** (upstream Quartz plugin loader fix) |
| **C13** | Tests / Harness | **Root `npm test` failed out-of-the-box after root `npm ci` (`ERR_MODULE_NOT_FOUND: 'jsdom'`) and silently tested stale `dist/`** (`local-plugins/theme-switcher/test/themeSwitcherScript.test.ts:5-6`). `jsdom` is only in `local-plugins/theme-switcher/package.json` and root `npm test` never rebuilds `local-plugins/theme-switcher/dist/`. | **Partially fixed in this PR** (`dist/` rebuilt and tested; moving `jsdom` or workspace wiring tracked as follow-up) |

### High

| ID | Area | Finding & Exact Location | Status |
| --- | --- | --- | --- |
| **H1** | Config / Perf | **Broken `@quartz-community/comments` (Giscus) enabled with `options: {}`** (`quartz.config.yaml:234-239`). Emitted `<div class="giscus">` and injected `https://giscus.app/client.js` with `data-repo="undefined"` on 484/504 pages. | **Fixed in this PR** (`enabled: false` until Giscus IDs are configured) |
| **H2** | Plugins / Correctness | **`local-plugins/theme-switcher/dist/` inline-bundled a private copy of `preact` / `preact/jsx-runtime`** (`local-plugins/theme-switcher/tsup.config.ts:25-26`). `noExternal: [/.*/]` overrode `external: [...SINGLETON_EXTERNALS]`. | **Fixed in this PR** (removed `noExternal`, rebuilt `dist/`, verified external `preact/jsx-runtime` import via test) |
| **H3** | Plugins / Reliability | **`ThemeSwitcher` inline scripts crashed when `localStorage` throws & expanded `String.replace` `$`-patterns** (`local-plugins/theme-switcher/src/components/ThemeSwitcher.tsx:24-49`, `themeSwitcher.inline.ts:10-26, 62-64`). Also did not clamp unknown `defaultPreset`. | **Fixed in this PR** (`try/catch` storage wrappers, callback `.replace()`, preset clamping, empty-alternatives guard + tests) |
| **H4** | Guards / Correctness | **`stripBrokenClassFromOpenTag` corrupted `data-class="broken"` and was non-idempotent** (`scripts/degrade-unresolved-links.mjs:154-160`). `\bclass=` matched inside `data-class=`. | **Fixed in this PR** (require leading whitespace + regression test) |
| **H5** | Guards / Reliability | **`check-external-links.mjs` classified 3xx without `Location` as OK, had unguarded `EISDIR` on `.html` dirs, and omitted IANA special-purpose IPv4 ranges** (`scripts/check-external-links.mjs:13, 39-44, 78, 95`). | **Fixed in this PR** (`code < 200 \|\| code >= 300`, `lstatSync.isFile()`, extended `publicAddress()` CIDR list + offline mock-server tests) |
| **H6** | Scripts / Reliability | **`build-garden.mjs` leaked `garden-stage-*` on `SIGINT`/`SIGTERM`, discarded `spawnSync` `error`/`signal`, lacked Windows `rmSync` retries, and was untestable** (`scripts/build-garden.mjs:14-36`). | **Fixed in this PR** (exported `buildGarden()`, signal cleanup, `maxRetries: 3`, explicit error/signal reporting + unit test suite) |
| **H7** | Plugins / Portability | **Windows `\dist` stripping bug in `validatePluginExternals` and broken semver range prefixes (`>=`, `^`, `~`) in `satisfiesVersion`** (`quartz/plugins/loader/gitLoader.ts:1009`, `quartz/plugins/loader/index.ts:27-44`). `satisfiesVersion(">=5.0.0", "4.5.0")` returned `true`. | **Fixed in this PR** (`[/\\]dist$`, range-prefix stripping + unit tests) |
| **H8** | Frontend / CSS & UX | **Dead CSS blocks in `quartz/styles/custom.scss:29-49` and missing `.sr-only` class for `tableMarkdown.ts:131`** (`custom.scss`, `tableMarkdown.ts`). Copy-status `<span>` rendered visibly inline next to the button because `.sr-only` was undefined. | **Fixed in this PR** (removed dead blocks, added `.sr-only`) |
| **H9** | Frontend / Runtime | **Layout thrashing in `wideContentScroll.ts:75-97`, eager table Markdown serialization in `tableMarkdown.ts:111`, and `document.body` `MutationObserver` fallback in `searchEmptyState.ts:147-148`**. | **Fixed in this PR** (batched read-then-write, lazy click-time serialization, skip observer when search DOM absent) |
| **H10** | Frontend / Perf | **Eager below-the-fold Graph (`d3@7` + `pixi.js@8` + double init) and eager 503-doc FlexSearch indexing on every `nav`** (`@quartz-community/graph`, `@quartz-community/search`). | **Follow-up** (lives in upstream `@quartz-community/*` npm packages; defer via `IntersectionObserver` / first-open trigger or upstream PR) |
| **H11** | Frontend / Perf | **Above-the-fold CLS from JS-injected `.read-later`/`.reader-actions` bar** (`quartz/components/scripts/readLater.ts:182` et al.) pushing `<article>` down 48–96px after hydration. | **Follow-up** (SSR reserved `.reader-actions` slot in `DefaultFrame` / `beforeBody`) |
| **H12** | CI / Workflows | **CI (`ci.yaml:68`) builds `-d docs` instead of `content/` + `guard:output`, while Netlify production deploys are blocked by live `guard:links`**; stale upstream workflows (`deploy.yaml` targeting nonexistent `main`, `docker-build-push.yaml` missing `permissions:`, broken `~/.npm` cache path on `windows-latest`). | **Follow-up** (separate CI workflow PR so Netlify/GitHub Actions behavior is reviewed explicitly) |
| **H13** | Docker / CLI | **`.dockerignore` leaks `.git/`, `private/`, `.env*` into a root Docker container** (`Dockerfile:16-22`); **static ESM import hoisting defeats Node version check in `quartz/bootstrap-cli.mjs:2-31`**. | **Follow-up** |
| **H14** | Docs / Slop | **Severely stale operational docs**: `skills/quartz-upstream-merge/SKILL.md` references nonexistent `quartz.lock.json` and `LXGW WenKai`; `Extra Readme.md:5,22` prescribes destructive `mv content/AboutTheGarden.md content/index.md` (which breaks `build-garden.mjs`); orphaned legacy v4 `action.sh:107,117` corrupts `custom.scss` on BSD/macOS and fails silently against v5 `custom.scss`. | **Follow-up** |
| **H15** | Plugins / Correctness | **Vendored `external-plugins/obsidian-flavored-markdown` bugs**: malformed `wikilinkRegex` breaks `enableInHtmlEmbed` (`transformer.ts:106-108`), `calloutLineRegex` corrupts fenced code blocks (`transformer.ts:110, 172`), `isResolvableWikilink` mishandles `[[#anchor]]` / folder index slugs (`transformer.ts:138-151`), and `FileTrieNode.insert` breaks last-write-wins for non-`index` slug collisions (`quartz/util/fileTrie.ts:75-94`). | **Follow-up** |

### Medium & Low (Selected High-Value Items)

| ID | Area | Finding & Exact Location | Status |
| --- | --- | --- | --- |
| **M1** | Config / Perf | `@quartz-community/crawl-links` omitted `lazyLoad: true` (`quartz.config.yaml:108-113`), leaving 84/84 `<img>` tags eager (including multi-MB PNGs: `9.56 MB`, `3.67 MB`, `3.62 MB`, `1.20 MB` in `public/extras/attachments/`). | **Fixed in this PR** (`lazyLoad: true` → 83/84 images lazy; WebP/AVIF asset compression tracked as follow-up) |
| **M2** | Utils / Correctness | `quartz/util/basesDates.ts:141-177` skipped `td[data-value]` update when whitespace surrounded `<code>`. | **Fixed in this PR** + test |
| **M3** | Utils / Correctness | `quartz/util/calloutTitle.ts:1-23` stripped trailing backslashes inside fenced code blocks, stripped escaped `\\`, and failed to split lone `\r`. | **Fixed in this PR** + test |
| **M4** | Guards / Correctness | `scripts/prepublish-guard.mjs`: `checkIndex` threw raw `TypeError` on non-array `page.links` (`L356`), `checkOutput` leaked raw `SyntaxError` on malformed JSON (`L391`), `checkFields` omitted `currentFile` causing false positives on relative canvas links (`L365`), `checkNote` didn't trim `draft`/`public` or check `metadata.slug` (`L208-213`), `loadCanvasAllowlist` validated traversal before `normalize()` (`L74-77`). | **Fixed in this PR** + tests |
| **M5** | Guards / Correctness | `scripts/degrade-unresolved-links.mjs`: replaced `<svg><a>` with invalid HTML `<span>` (`L189`), case-sensitive `.html` check (`L66`). | **Fixed in this PR** + tests |
| **M6** | Frontend / CSS | `quartz/util/theme.ts:280-345` duplicated ~45 CSS custom property aliases verbatim in `:root[saved-theme="dark"]`; Sass emitted `@charset "UTF-8";` inside `@layer quartz-base`. | **Fixed in this PR** |
| **M7** | Tests / Hygiene | `tests/theme-action.test.mjs:15` leaked temp directories; `local-plugins/theme-switcher/test/themeSwitcherScript.test.ts:93-116` mutated `globalThis` without restoring descriptors. | **Fixed in this PR** |
| **M8** | Frontend / Bloat | `renderPage.tsx:419-475` emits 56 `data-*` i18n attributes (~4.2 KB) on every page's `<body>`; `atlas/bases/全库ob文件.base.html` is **3.85 MB** of static HTML; `@quartz-community/recent-notes` and `@quartz-community/stacked-pages` mount in `afterBody` without explicit `layout:` slots; `randomWander.scss:47` & `readingComfort.scss:129` add `margin-inline-end: 0.5rem` on top of `.reader-actions { gap: 0.5rem }`. | **Follow-up** |
| **M9** | Tests / Quality | Tautological copy-paste tests in `quartz/components/scripts/popover.test.ts:64-184` and `search.test.ts:13-166`; live Google Fonts network call & repo `.quartz-cache` write in `quartz/plugins/ogImageCjk.test.ts:91-200`; 350 MB `node.exe` copy on Windows in `gitLoader.test.ts`; `0` tests in `external-plugins/obsidian-flavored-markdown`. | **Follow-up** |
| **M10** | Docs / Config | `DESIGN.md` drift (`QUARTZ_THEME` unset behavior, `--space-*` tokens, focus outline spec); `quartz.config.yaml` schema drift (`analytics: null` vs `quartz-plugins.schema.json`); missing `.obsidian`/`templates` in `ignorePatterns`; 9 unused `@quartz-*` deps in `package.json`. | **Follow-up** |

---

## 3. Blast-Radius Test Coverage Matrix (`#03 Test-Debt Pass`)

Ranked by **Blast Radius = Probability × Production Impact**:

| Rank | Module / Critical Path | Before | After This PR | What Changed |
| ---: | --- | --- | --- | --- |
| **1** | `scripts/build-garden.mjs` | **0%** (unexported side-effect script) | **Covered** (`tests/build-garden.test.mjs`) | Exported `buildGarden()`; added 4 behavioral tests covering homepage staging without mutating `content/`, `index.md` conflict abort + cleanup, non-zero Quartz exit propagation, `spawnSync` error/signal handling, and `richContent` stripping with RSS preservation. |
| **2** | `external-plugins/obsidian-flavored-markdown` | **0%** (`passWithNoTests: true`) | **0% (Follow-up)** | Vendored plugin (`0.1.0`) shadows npm `0.1.2`; recommend either converging onto upstream npm package or adding unified pipeline tests for wikilinks, embeds, callouts, XSS escaping, and Mermaid. |
| **3** | `scripts/check-external-links.mjs` | **~25%** (6 negative IPs only; 0 positive `publicAddress`, 0 `status()` tests) | **Covered** (`tests/check-external-links.test.mjs`) | Added offline behavioral suite with local `http.createServer`: positive + negative `publicAddress()` across all private & IANA special-purpose CIDRs, SSRF pre-DNS blocks, DNS-to-private-IP blocks, redirect chains & >5-hop cap, 3xx-without-Location → `unverified`, malformed URL resilience, and `.html` dir `EISDIR` safety. |
| **4** | `quartz/plugins/emitters/componentResources.ts` | **0% behavioral** (`indexOf` source checks only) | **Behavioral E2E added** (`componentResources.test.ts`) | Added real `esbuild` + `sassPlugin` compilation & `ComponentResources().emit()` test verifying single consolidated CSS (0 `@charset`, 0 `component-*.css`), single minified `postscript` (0 `script-*` chunks), valid JS syntax, and `prescript` async stylesheet + reader-mode hooks. |
| **5** | `scripts/prepublish-guard.mjs` edge paths | **~75%** | **Expanded** (`tests/prepublish-guard.test.mjs`) | Added tests for `loadCanvasAllowlist` (missing/malformed/BOM/traversal/percent-encoded `%2e%2e`), `checkNote` whitespace-trimmed `draft`/`public` & `metadata.slug`, `checkCanvas` `node.background` scanning, non-array `page.links` & malformed `contentIndex.json` fail-closed errors, and relative canvas links in `contentIndex.json`. |
| **6** | `scripts/degrade-unresolved-links.mjs` edge paths | **~65%** | **Expanded** (`tests/degrade-unresolved-links.test.mjs`) | Added tests for self-origin `https://garden.oldwinter.top/...` & `//garden.oldwinter.top/...` links, `data-class="broken"` preservation & 2-pass idempotency, SVG `<a>` preservation, malformed `%`-encoding, and XSS HTML escaping in sanitized path text. |
| **7** | `quartz/components/Head.tsx` & `renderPage.tsx` | Partial (`Head` meta URLs; `renderPage` transcludes) | **Expanded** (`Head.test.ts`, `renderPage.test.ts`) | Added tests for async Google Fonts + CORS preconnect + `modulepreload` + removed `cdnjs` preconnect; VM execution test proving lazy `fetchData` Thenable does 0 fetches on eval and deduplicates concurrent `await`s; conditional KaTeX filtering on non-math vs math trees. |
| **8** | `local-plugins/theme-switcher` | ~60% (stale `dist/`, global pollution) | **Expanded** (`themeSwitcherScript.test.ts`) | Restored `globalThis` descriptors via `t.after()`; added tests for throwing `localStorage`, `$'`/`$$`/`$&` in `storageKey`, unknown `defaultPreset` clamping, and verifying `dist/` imports `preact/jsx-runtime` externally. |
| **9** | `quartz/util/basesDates.ts`, `calloutTitle.ts`, `quartz/plugins/loader/{index,gitLoader}.ts` | Partial (missed edge cases) | **Expanded** (`basesDates.test.ts`, `calloutTitle.test.ts`, `tests/plugin-loader-portability.test.ts`) | Added tests for whitespace around `<code>` in Bases `<td>`, fenced code blocks / escaped `\\` / lone `\r` in `calloutTitle`, semver range prefixes (`>=`/`^`/`~`) in `satisfiesVersion`, and Windows `\dist\index.js` in `validatePluginExternals`. |
| **10** | `tests/repository-contracts.test.mjs` | CI + Netlify engine versions | **Expanded** | Added contract checks locking in `netlify.toml` immutable caching + security headers and `quartz.config.yaml` (`lazyLoad: true`, broken `comments` disabled). |

---

## 4. Prioritized Follow-Up Roadmap (Next Wave)

1. **P0 — Lazy-load below-the-fold Graph (`d3@7` + `pixi.js@8`) and lazy-index Search (503 docs)** + emit a slim `navIndex.json` (~12 KB Brotli for Explorer/Wander so full-text `contentIndex.json` loads only when Search is opened).
2. **P0 — Compress oversized multi-MB PNGs** in `content/Extras/Attachments/` (`9.56 MB`, `3.67 MB`, `3.62 MB`, `1.20 MB`) to WebP/AVIF (requires owner approval since files live under `content/`).
3. **P1 — CI & Netlify pipeline hygiene**: build `content/` + run `guard:output` in `.github/workflows/ci.yaml`, move live `guard:links` to scheduled/PR checks so third-party 404s don't stall Netlify deploys, fix Windows npm cache path (`cache: 'npm'`), add `permissions:` to `docker-build-push.yaml`, and remove/fix stale `deploy.yaml` (`main` → `v5`).
4. **P1 — Security & vendored plugin cleanup**: either converge `./external-plugins/obsidian-flavored-markdown` onto upstream `@quartz-community/obsidian-flavored-markdown` or patch its raw HTML interpolations & add a unit test suite; replace shell-interpolated `execAsync`/`execSync` in `quartz/cli/plugin-git-handlers.js`; harden `.dockerignore` + add `USER node` in `Dockerfile`.
5. **P2 — Eliminate above-the-fold CLS & remaining HTML bloat**: reserve an SSR `.reader-actions` slot before `<article>`, move static `zh-CN` `<body>` `data-*` i18n labels (~4.2 KB/page) into a cached dictionary, and update stale docs (`Extra Readme.md`, `skills/quartz-upstream-merge/SKILL.md`, `DESIGN.md`).
6. **P2 — Remaining test-debt cleanup**: replace tautological `popover.test.ts` & `search.test.ts`, isolate `ogImageCjk.test.ts` from live network & repo `.quartz-cache`, and wire `local-plugins/theme-switcher` build + `jsdom` cleanly into root `npm test`.

---

## 5. Verification Summary

- `npm ci --engine-strict=false` and `npm ci --engine-strict=false --prefix local-plugins/theme-switcher` (local npm `11.21.3`; `.npmrc` untouched)
- `npm run check --prefix local-plugins/theme-switcher` (`tsc --noEmit && tsup`): **PASS**
- `tsc --noEmit`: **PASS (0 errors)**
- `prettier . --check`: **PASS**
- `tsx --test` (**2 consecutive runs** for zero-flake verification): **438 passed, 0 failed, 3 skipped** (Windows-only `bash` tests in `tests/theme-action.test.mjs`)
- `node scripts/prepublish-guard.mjs source`: **PASS** (`{ files: 430, notes: 314, canvases: 19 }`)
- Full local production build (`install-plugins` + `node scripts/build-garden.mjs` + `node scripts/prepublish-guard.mjs output`): **PASS** (`{ files: 1450, entries: 503, canvasPages: 19 }`)
