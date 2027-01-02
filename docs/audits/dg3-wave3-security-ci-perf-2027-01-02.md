# `oldwinter/dg3` Wave 3 Audit & Hardening Report: Security, CI Speedup, Lazy Loading & Read-Only Media Ledger (2027-01-02)

> **Scope & Methodology**: 5-subagent parallel read-only audit strictly disjoint from open PR #73 (`oldwinter/tm-dg3-perf-tests`, 40 files) and with **zero edits under `content/`**, followed by minimal verified fixes, dedicated unit tests, and real local production builds on Windows 11 (`Node v26.15.1`, `Quartz v5.0.0`, `314` published notes, `19` allowlisted canvases, `1,507` emitted output files passing `guard:source` and `guard:output`).
>
> **Prompts Applied**: `#31 Pre-Launch Security Check` · `#33 Faster CI` · `#09 Benchmark Optimization Loop` · `#68 Runtime-Proof-Only Gate`

---

## 1. Executive Summary & Measured Runtime Impact (`#68`)

### 1.1 Client-Side Graph, Search & Mobile Explorer Lazy-Loading (`#09`)

Measured directly on real local production builds (`docs` before vs. after, and full `content/` garden build `public/` passing `npm run guard:output`):

| Metric | Baseline (`v5` @ `80d699c`) | After Wave 3 | Measured Delta |
| --- | ---: | ---: | ---: |
| Initial first-party JS loaded per page (`prescript` + `postscript` + eager `script-*`) | **244,014 B** raw / **85,690 B** gz / **75,723 B** br | **159,718 B** raw / **54,470 B** gz / **47,418 B** br | **-84,296 B (-34.55%)** raw / **-31,220 B (-36.43%)** gz / **-28,305 B (-37.38%)** br |
| Eager Graph chunk on initial page load | `20,852 B` raw (`7,696 B` br) | **Deferred** (`lazy-graph-2146f231.js`, `importedEagerly: false`) | Loads only on `IntersectionObserver` (`+200px`) or Global Graph click/`Cmd+G` |
| Eager Search chunk on initial page load | `75,181 B` raw (`23,718 B` br) | **Deferred** (`lazy-search-1f109963.js`, `importedEagerly: false`) | Loads only on click/focus/`Cmd+K`/`Cmd+Shift+K` or `sessionStorage("search-term")` |
| Eager third-party CDN JS from Graph (`d3@7` + `pixi.js@8`) | **2,921,714 B** raw / **614,862 B** gz / **457,590 B** br | **0 B** on initial page load | **-2.79 MiB (-100%)** off critical path |
| PixiJS CDN bundle when Graph *is* activated | `pixi.js@8/dist/pixi.js` (**2,641,092 B** unminified dev build) | `pixi.js@8/dist/pixi.min.js` (**919,821 B**) | **-1,721,271 B (-65.2%)** raw / **-262,978 B (-50.4%)** gz / **-174,811 B (-46.0%)** br |
| Eager Search FlexSearch indexing on `"nav"` (measured on 314 real `content/` notes) | **861.5–1,557.9 ms** cold wall / **391 ms** desktop CPU / **1,704** `setTimeout(0)` yields / **+52–58 MB** V8 heap | **0 ms** CPU / **0** timers / **0 MB** heap on initial load; modal opens in `<1 ms` on click/`Cmd+K` | **-100%** eager main-thread search indexing |
| Mobile Explorer (`<=800px`, hidden via `.desktop-only`) | Eager `fetchData` + hidden DOM tree on mobile | Deferred until `(min-width: 801px)` matches | Avoids wasted hidden sidebar work on mobile |

> **Dual Compatibility (`v5` + PR #73)**: `LazyComponentChunks` (`quartz/plugins/emitters/lazyComponentChunks.ts`) + `decorateExternalComponent` (`quartz/plugins/loader/lazyComponentScripts.ts`) hooks exclusively into `componentLoader.ts`, `emitters/index.ts`, and `config-loader.ts` (0/40 overlap with PR #73). Chunk URLs resolve dynamically from `import.meta.url` across both `v5` per-script (`/static/scripts/script-*.js`) and PR #73 / `--serve` root (`/postscript-*.js`) topologies, and prefetch bare `fetchData` cleanly with both `v5`'s eager Promise and PR #73's lazy Thenable.

### 1.2 GitHub Actions Security & CI Speedup (`#31` + `#33`)

Baseline GitHub Actions timings from PR #73 run `53282759667` (`Build and Test`) & `53282759706` (`Build Preview Deployment`) on `oldwinter/dg3`:

- `build-and-test (ubuntu-latest)`: **45s** (`Run npm ci`: 3s, `Check types and style`: 3s, `Test`: 7s, `Build docs`: 14s).
- `build-and-test (windows-latest)`: **100s** (critical path — `Setup npm`: 16s, `Cache dependencies`: **0s / 100% miss because `~/.npm` != `%LOCALAPPDATA%\npm-cache`**, `Run npm ci`: 9s, `Check types and style`: 5s, `Test`: 11s, `Build docs`: 24s).
- `Build Preview`: **46s** on every PR to any branch, re-running `npm run check` and uploading `preview-build` with default 90-day retention despite `deploy-preview.yaml` skipping on forks.

**Implemented Hardening & Speedups (all 6 workflows + `.github/dependabot.yml`)**:

1. **Least-privilege permissions & credential hygiene across all 6 workflows**:
   - Added top-level `permissions: {}` on every workflow (`ci.yaml`, `build-preview.yaml`, `deploy.yaml`, `docker-build-push.yaml`, `deploy-v5.yaml`, `deploy-preview.yaml`).
   - Added `persist-credentials: false` to all 6 `actions/checkout` steps (eliminates `.git/config` `GITHUB_TOKEN` persistence, including the Docker `COPY . .` token-leak path in `docker-build-push.yaml`).
   - Isolated `pages: write` + `id-token: write` to `deploy.yaml`'s `deploy` job only (`build` job holds `contents: read` only, upgraded from EOL-approaching `ubuntu-22.04` to `ubuntu-latest`).
   - Added explicit `permissions: { contents: read, packages: write }` to `docker-build-push.yaml`, removed floating `image=moby/buildkit:master`, unused QEMU and cosign-installer steps, added `Dockerfile`/`.dockerignore` path triggers, and upgraded `cache-to: type=gha,mode=max`.
   - Added `github.event.workflow_run.head_repository.full_name == github.repository` guard to `deploy-preview.yaml`.
   - Kept 100% of GitHub Actions pinned to 40-char commit SHAs and expanded `.github/dependabot.yml` to cover `/local-plugins/theme-switcher` (`npm`) and `/` (`docker`).
2. **CI latency fixes**:
   - Replaced broken manual `~/.npm` cache (100% cache miss on Windows, confirmed locally via `npm config get cache` → `C:\Users\Administrator\AppData\Local\npm-cache`) with `actions/setup-node` built-in `cache: npm` (tracking both root and `local-plugins/theme-switcher/package-lock.json` in `ci.yaml`).
   - Added `concurrency` groups with `cancel-in-progress: true` on PRs across `ci.yaml`, `build-preview.yaml`, `docker-build-push.yaml`, and `deploy-preview.yaml`.
   - Removed ineffective `.quartz/plugins` cache round-trips (0 enabled remote Git plugins in `quartz.config.yaml`).
   - Switched CI validation checkouts (`ci.yaml`, `build-preview.yaml`) to `fetch-depth: 1` while preserving `fetch-depth: 0` on production deploy workflows (`deploy.yaml`, `deploy-v5.yaml`) for `created-modified-date`.
   - Added `npm_config_audit=false`, `npm_config_fund=false`, `npm_config_update_notifier=false`, gated OS-independent `npm run check` to `ubuntu-latest` on `ci.yaml`, scoped `build-preview.yaml` to `branches: [v5]` without duplicating `npm run check`, and set `retention-days: 1` on `preview-build` artifacts.
   - Added explicit `timeout-minutes` to every job lacking one.

---

## 2. Verified Security & Reliability Hardening (`#31`)

Every finding below was reproduced before patching and is locked by automated tests in `tests/wave3-security-ci.test.mjs`, `quartz/plugins/emitters/security.test.ts`, and `quartz/plugins/loader/lazyComponentScripts.test.ts`:

| Severity | Area | Exact File(s) | Vulnerability / Bug Fixed |
| --- | --- | --- | --- |
| **CRITICAL** | CLI Command & Arg Injection | `quartz/cli/plugin-data.js`, `quartz/cli/plugin-git-handlers.js`, `quartz/cli/handlers.js` | Replaced all shell-interpolated `execAsync`/`execSync` calls (`git clone/ls-remote/fetch/reset/checkout`, `npm install ${parsed.name}`, `git add ${LOCKFILE_PATH}`) with `execFile`/`execFileSync`/`spawnSync` argv arrays + `--` separators + strict allowlist validators (`validatePluginName`, `validateNpmPackageName`, `validateGitRef`, `validateGitCommit`, `validateGitHttpsUrl`). |
| **CRITICAL** | CLI Path Traversal & Arbitrary Delete | `quartz/cli/plugin-data.js`, `quartz/cli/plugin-git-handlers.js` | `handlePluginRemove(["../../dir"])`, `cloneWithSubdirAsync`, `handlePluginPrune`, and `linkPeerPlugins` joined untrusted names/subdirs directly into `fs.rmSync(..., { recursive: true })` / `fs.cpSync`. Enforced `resolvePluginDir()` and `resolveSubdirPath()` containment everywhere. |
| **HIGH** | Vendored OFM DOM XSS (Mermaid) | `external-plugins/obsidian-flavored-markdown/src/scripts/mermaid.inline.ts` (+ rebuilt `dist/`) | Replaced `node.innerText` → `node.innerHTML = oldText` with `node.textContent` and tightened `securityLevel: "loose"` → `"strict"`. |
| **HIGH** | Vendored OFM Raw HTML / Attribute Injection & `javascript:` URIs | `external-plugins/obsidian-flavored-markdown/src/transformer.ts` (+ rebuilt `dist/`) | Eliminated 7 live-verified XSS/HTML injections across video embeds, `.svg`/`.mp4`/`.mp3`/`.pdf` wikilink embeds, page transclusions (`data-url`/`data-block`/`data-embed-alias`), `==highlight==`, broken wikilinks, `enableInHtmlEmbed`, and `[[javascript:...]]` links using HAST-backed mdast nodes, `escapeHTML`, and `isSafeUrl()`. |
| **HIGH** | Emitter Output Traversal & Symlink Escape | `quartz/plugins/emitters/{helpers,assets,static}.ts` | `write()` had no output-root check (e.g. `tags: ["../../escaped"]` wrote outside `public/`); `Assets`/`Static` copied symlinks without `realpath` containment and threw `ENOENT` on repeated watch delete. Added `resolveSafeOutputPath()`, `realpath` containment, and `fs.promises.rm(..., { force: true })`. |
| **HIGH** | Dev Server Open Redirect, Traversal Oracle, LAN Exposure & Mutex Deadlock | `quartz/cli/handlers.js`, `quartz/cli/args.js` | `GET //evil.example/..` returned `302 Location: //evil.example/../`; `GET /../package.json` probed outside `public/`; server bound `0.0.0.0` by default; `serve()` lacked `try/finally` around `buildMutex`; closed WebSockets leaked. Extracted & hardened `resolveServeRequest()`, defaulted `--host` to `127.0.0.1`, added `try/finally`, and switched WS broadcasts to `wss.clients`. |
| **HIGH** | Cross-Origin / `data:` Fetch & Selector Injection | `quartz/components/scripts/{util.ts,popover.inline.ts}`, `external-plugins/.../src/scripts/util.ts` | Restricted `fetchCanonical` and `popover.inline.ts` to same-origin `http:`/`https:` URLs only; replaced raw `#popover-internal-${hash}` selector interpolation with safe `getElementById` + `CSS.escape` fallback. |
| **HIGH** | Container Secret Leak & Root Execution | `Dockerfile`, `.dockerignore` | Expanded `.dockerignore` to exclude `.git`, `.env*`, `private`, `.obsidian`, `content`, `.quartz-cache`, `docs`, `tests`; moved `package*.json` copy before `npm ci` to fix layer cache busting; added `--no-install-recommends`, `npm cache clean --force`, `USER node`, `EXPOSE 8080 3001`, and `CMD ["node", "./quartz/bootstrap-cli.mjs", "build", "--serve", "--host", "0.0.0.0"]`. |
| **HIGH** | Watch-Mode Ignore Bypass & State Bugs | `quartz/build.ts`, `quartz/util/glob.ts` | Fixed `minimatch` missing `{ dot: true }` and directory-prefix matching (previously bypassed `"private"` and `".obsidian"` in watch mode), `isGitIgnored({ cwd: argv.directory })`, draining `changes` inside the mutex, preserving delete metadata before `contentMap.delete`, clearing `changesSinceLastBuild`, and `try/finally` around `buildQuartz` mutex. |
| **HIGH** | `action.sh` Portability & Symlink Hardening | `action.sh` | Replaced GNU-broken `sed -ir` (created stray `custom.scssr` and silently failed on Quartz v5 `custom.scss`) and non-portable `sed -i` with portable `awk` + atomic temp-file swap supporting both `@use "./base.scss";` and `@use "./variables.scss"`; added `git clone -c core.symlinks=false`, symlink check, unique `mktemp -d` backup, and `INT`/`TERM` traps. |
| **MEDIUM** | Polynomial ReDoS in OFM Regexes | `external-plugins/obsidian-flavored-markdown/src/transformer.ts` (+ rebuilt `dist/`) | Replaced quadratic `calloutRegex`, `calloutLineRegex`, and `wikilinkImageEmbedRegex` (previously ~158 ms + ~98 ms at `n=8000`) with disjoint $O(N)$ regexes and linear `parseWikilinkImageAlias()` (live-verified `10.4 ms` total for both `n=8000` payloads combined). |
| **MEDIUM** | Prototype Lookup Crashes / Pollution | `external-plugins/.../transformer.ts`, `quartz/cli/plugin-git-handlers.js`, `quartz/plugins/loader/{conditions,config-loader}.ts`, `quartz/components/registry.ts` | Fixed `> [!constructor]` `DataCloneError` build crash (`Object.hasOwn(calloutMapping, ...)`), `getCondition("toString")` returning `Object.prototype.toString`, `buildLayoutForEntries` prototype keys, `handlePluginConfig` `--set __proto__`, TS code injection in `parseExportsFromDts`/`regeneratePluginIndex`, and `ComponentRegistry` cache-ID collision after `setOptionOverrides()`. |
| **LOW** | Protocol-Relative URL Edge Case | `quartz/components/scripts/randomWander.ts` | Normalized trailing slashes on `basePath` so `randomWanderHref("/", "slug")` returns `"/slug"` instead of `"//slug"`. |

---

## 3. Read-Only Attachment & Media Bloat Audit Ledger (`content/` — Zero Edits Made)

> **Strictly Read-Only**: No file under `content/` was created, modified, or deleted. All image savings below were measured **live in memory** via `sharp@0.35.4` (`toBuffer()` only, pixel-verified for true lossless PNGs).

### 3.1 `content/` File & Media Summary

All **430 files** (`22,086,796 B` / `21.064 MiB`) pass `quartz.config.yaml` `ignorePatterns` (`0` ignored files). Non-markdown binary media copied raw by the `Assets` emitter consists of **12 files totaling `20,653,596 B` (`19.697 MiB`)**:

| Category / Extension | Published Count | Exact Bytes | Size (MiB) | Share of Media Bytes |
| --- | ---: | ---: | ---: | ---: |
| `.png` (raw `Assets`) | 8 | 19,903,993 | 18.982 MiB | 96.37% |
| `.jpeg` (raw `Assets`) | 3 | 407,926 | 0.389 MiB | 1.98% |
| `.pdf` (raw `Assets`) | 1 | 341,677 | 0.326 MiB | 1.65% |
| **Media Subtotal (`Assets`)** | **12** | **20,653,596** | **19.697 MiB** | **100.00%** |
| `.canvas` + `.base` (rendered HTML) | 104 | 469,377 | 0.448 MiB | — |
| `.md` notes | 314 | 963,823 | 0.919 MiB | — |
| **Grand Total (`content/`)** | **430** | **22,086,796** | **21.064 MiB** | — |

### 3.2 Critical Orphan Finding: 98.35% of Published Media Bytes Have Zero References

Cross-checking all 12 media files against every `.md`, `.canvas`, `.base`, frontmatter field, wikilink, markdown link, HTML attribute, URL-encoded/slugified path, `quartz/`, and `scripts/`:

- **11 of 12 media files (all 11 images = `20,311,919 B` / `19.371 MiB`, 98.35% of media bytes) are UNREFERENCED ORPHANS** (imported in commit `801708ba`; all 84 active note images are already hosted externally on `pub-pic.oldwinter.top`, etc.).
- **Only 1 file (`Extras/Attachments/keep-one-sentence.pdf`, `341,677 B`) is actively referenced** (`Spaces/Published/keep-one-sentence.md:14`).

### 3.3 Ranked Multi-MB & Complete Media Inventory + Live In-Memory `sharp` Savings Ledger

Rows **#1–#4** are all multi-MB (`>= 1 MB`) assets (`18,475,885 B` / `17.620 MiB` = **89.5%** of all media). Note that **7 of 8 PNGs carry an unused 4th alpha channel** (100% opaque RGBA `colorType=6` stored instead of 24-bit RGB `colorType=2`):

| Rank | Path (relative to `content/`) | Dimensions & Alpha | Current Bytes | True Lossless PNG (`palette:false`) | WebP Lossless | WebP q82 (Full) | WebP q82 (`<=1600px`) | AVIF q55 (Full) | Reference Status |
| ---: | --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | --- |
| **1** | `Extras/Attachments/Pasted image 20250714203422.png` | 3872×2562 (unused alpha) | **9,785,609** | 8,543,881 (-12.7%) | 5,477,400 (-44.0%) | 1,586,952 (-83.8%) | **195,328 (-98.0%)** | 806,420 (-91.8%) | **ORPHAN (>=1 MB)** |
| **2** | `Extras/Attachments/Images/canvas中直接引用的图片/Cursor界面.png` | 2108×2478 (unused alpha) | **3,757,710** | 3,111,659 (-17.2%) | 2,094,106 (-44.3%) | 308,888 (-91.8%) | **198,074 (-94.7%)** | 186,988 (-95.0%) | **ORPHAN (>=1 MB)** |
| **3** | `Extras/Attachments/Images/canvas中直接引用的图片/obsidian canvas界面.png` | 2108×2478 (unused alpha) | **3,705,127** | 3,048,159 (-17.7%) | 2,123,068 (-42.7%) | 238,768 (-93.6%) | **148,308 (-96.0%)** | 159,525 (-95.7%) | **ORPHAN (>=1 MB)** |
| **4** | `Extras/Attachments/Images/Images4canvas/live-ui-mockups/wechat-channels-live-ui-mockup.png` | 720×1560 (unused alpha) | **1,227,439** | 820,354 (-33.2%) | 656,864 (-46.5%) | **38,134 (-96.9%)** | 38,134 (-96.9%) | 23,033 (-98.1%) | **ORPHAN (>=1 MB)** |
| 5 | `Atlas/Draws/Cropped/cropped_OpenSearch Service Vector Database 最佳实践 20250915.light.png` | 3840×2160 (unused alpha) | 908,745 | 452,494 (-50.2%) | 338,262 (-62.8%) | 82,200 (-91.0%) | **30,148 (-96.7%)** | 48,280 (-94.7%) | **ORPHAN** |
| 6 | `Extras/Attachments/keep-one-sentence.pdf` | 1-page A4 Chromium Skia PDF 1.4 | 341,677 | *(See PDF note below)* | — | — | — | — | **Referenced** (`keep-one-sentence.md:14`) |
| 7 | `Extras/Attachments/PixPin_2025-09-25_22-41-23.png` | 801×597 (unused alpha) | 225,885 | 91,906 (-59.3%) | 71,994 (-68.1%) | **17,602 (-92.2%)** | 17,602 (-92.2%) | 12,045 (-94.7%) | **ORPHAN** |
| 8 | `Extras/Attachments/5AC357EF-28D8-479E-B5F0-868035A61F6C_1_105_c.jpeg` | 768×1024 JPEG | 202,458 | *(MozJPEG q82: 104,652)* | — | 89,996 (-55.5%) | 89,996 (-55.5%) | 61,807 (-69.5%) | **ORPHAN** |
| 9 | `Extras/Attachments/CleanShot 2025-07-15 at 19.40.50@2x.png` | 1928×1382 (unused alpha) | 195,635 | 106,315 (-45.7%) | 68,304 (-65.1%) | 50,872 (-74.0%) | **39,748 (-79.7%)** | 30,132 (-84.6%) | **ORPHAN** |
| 10 | `Extras/Attachments/A3BEAD61-1336-41AE-A448-31F8B9773674_1_105_c.jpeg` | 768×1024 JPEG | 109,496 | *(MozJPEG q82: 55,003)* | — | 29,866 (-72.7%) | 29,866 (-72.7%) | 22,945 (-79.0%) | **ORPHAN** |
| 11 | `Extras/Attachments/Images/Icons/icon-cc-image-微信.png` | 2048×2048 (real alpha) | 97,843 | 97,843 (0.0%) | 39,326 (-59.8%) | 38,650 (-60.5%) | **33,002 (-66.3%)** | 18,017 (-81.6%) | **ORPHAN** |
| 12 | `Extras/Attachments/712C7390-E473-40B9-BC56-6D9FDD40EC5E_1_105_c.jpeg` | 770×1020 JPEG | 95,972 | *(MozJPEG q82: 48,319)* | — | 35,800 (-62.7%) | 35,800 (-62.7%) | 26,293 (-72.6%) | **ORPHAN** |

### 3.4 Aggregate Media Savings Options (Owner Decision Required Before Touching `content/`)

| Strategy | Scope | Before | After | Savings | Savings (%) |
| --- | --- | ---: | ---: | ---: | ---: |
| **0. Prune 11 unreferenced orphan images at Obsidian Syncer source** *(recommended)* | All 12 media | 20,653,596 B | **341,677 B** | **20,311,919 B (19.37 MiB)** | **-98.35%** |
| **1. True bit-exact lossless PNG (strip unused alpha) + original JPEGs** | 11 images | 20,311,919 B | 16,680,537 B | 3,631,382 B (3.46 MiB) | -17.88% |
| **2. Lossless WebP (PNGs) + WebP q82 (JPEGs)** | 11 images | 20,311,919 B | 11,024,986 B | 9,286,933 B (8.86 MiB) | -45.72% |
| **3. WebP q82 (full resolution)** | 11 images | 20,311,919 B | 2,517,728 B | 17,794,191 B (16.97 MiB) | -87.60% |
| **4. WebP q82 + resize `max-width: 1600px`** | 11 images | 20,311,919 B | **856,006 B** | **19,455,913 B (18.56 MiB)** | **-95.79%** |
| **5. AVIF q55 (full resolution)** | 11 images | 20,311,919 B | 1,395,485 B | 18,916,434 B (18.04 MiB) | -93.13% |

- **PDF note (`Extras/Attachments/keep-one-sentence.pdf`, `341,677 B`)**: Binary inspection shows 1 A4 page generated by Chromium `Skia/PDF m161` with only `4,768 B` of embedded images and `~208,397 B` of uncompressed PDF 1.4 Type 3 font descriptors & xref tables. Use lossless PDF 1.5+ object-stream compression (`qpdf --object-streams=generate --recompress-flate --compression-level=9` or `mutool clean -ggg -z`) rather than Ghostscript image downsampling.
- **`quartz/static/` note (`72,721 B` across 4 files)**: `quartz/static/og-image.png` (`46,089 B`, unused alpha) compresses losslessly to `31,320 B` (-32.0%) and `quartz/static/icon.png` (`17,368 B`) to `13,739 B` (-20.9%).

---

## 4. Verification Summary (`#68 Runtime-Proof-Only Gate`)

- **Zero-conflict check vs. PR #73 (`40` files)**: `git diff --name-only origin/v5...HEAD` confirmed **0 overlapping files** and **0 files modified under `content/`**.
- **Typecheck & formatting**: `npm run check` (`tsc --noEmit && npx prettier . --check`) — **PASS**.
- **Full test suite (2× repeat)**: `npm test` (all existing suites + 31 new Wave 3 tests across `tests/wave3-security-ci.test.mjs`, `quartz/plugins/loader/lazyComponentScripts.test.ts`, and `quartz/plugins/emitters/security.test.ts`) — **PASS ×2**.
- **Publication guards & production build**: `npm run guard:source` (`430` files, `314` notes, `19` canvases), `node scripts/build-garden.mjs` (`1,508` emitted files), and `npm run guard:output` (`1,507` files, `503` entries, `19` canvas pages) — **ALL PASS**.
