# Feature: Navigation, Sidebar, TOC & Interactive Canvas

## Scope & Implementation

- **Homepage mapping**: `scripts/build-garden.mjs` maps `content/AboutTheGarden.md` to `public/index.html` (`<title>AboutTheGarden</title>`, `<h1>AboutTheGarden</h1>`).
- **SPA router & breadcrumbs**: `quartz.config.yaml` enables `enableSPA: true`, `@quartz-community/breadcrumbs` (`not-index`), `@quartz-community/explorer` (`desktop-only`), `@quartz-community/table-of-contents` (`desktop-only`, `has-toc`), and `@quartz-community/canvas-page`.
- **Canvas gallery**: `content/🍀 花园导览/🖼️ 精选知识画布画廊.md` links all 19 allowlisted `.canvas` files listed in `scripts/canvas-allowlist.json`.
- **404 page**: `public/404.html` renders `<h1>404</h1>`, `私有笔记或笔记不存在。`, and a `返回首页` link.

## Deterministic Coverage

- `tests/e2e/smoke.e2e.ts`:
  - Homepage renders title, H1, site logo link, key guide/gallery links, Search trigger, and zero first-party console/page errors.
  - Unknown route renders `404` page with `返回首页` link and zero first-party runtime errors.
- `tests/e2e/navigation.e2e.ts`:
  - Homepage -> `🧰 本库使用指南` SPA transition updates title, H1, breadcrumbs, and section heading.
  - Canvas gallery -> `AI Agents 学习路线图` opens `AI_Agents_Roadmap` with `Zoom in`, `Zoom out`, `Toggle sidebar`, and rendered Canvas nodes (`Agent Loop`).
  - Desktop Table of Contents (`目录`) collapses (`aria-expanded="false"`).
  - Desktop Explorer (`探索`) collapses (`.explorer.collapsed`, `aria-expanded="false"`).

## Explore Charters

1. **Internal links & breadcrumbs (first-time reader)**:
   `Starting at /, follow internal links into 🧰 本库使用指南 and 🍀 花园导览, use breadcrumbs and browser back navigation to return home, and report broken links, missing headings, or stale titles.`
2. **Canvas gallery & pan/zoom controls (interactive visual check)**:
   `Starting at /🍀-花园导览/🖼️-精选知识画布画廊, open 2 different interactive Canvas pages, test Zoom in, Zoom out, Reset view, and Toggle sidebar, and report blank canvases, overlapping controls, or navigation dead ends.`
3. **Responsive mobile outline & narrow viewport (layout check)**:
   `Starting at /🍀-花园导览/🖼️-精选知识画布画廊 on a 390x844 mobile viewport, open the mobile Explorer drawer and mobile outline dialog, verify headings jump cleanly, and report horizontal overflow or unreachable controls.`
