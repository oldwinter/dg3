# Feature: Dark Mode, Theme Presets & Reading Preferences

## Scope & Implementation

- **Dark mode**: `@quartz-community/darkmode` button (`aria-label="暗色模式"`) toggles `html[saved-theme]` (`light` / `dark`), `body.theme-light` / `body.theme-dark`, and persists `localStorage.theme`.
- **Theme preset switcher**: Local plugin `local-plugins/theme-switcher` renders `<select aria-label="主题预设">` with 10 presets (`linear`, `raycast`, `apple`, `notion`, `vercel`, `claude`, `stripe`, `figma`, `spotify`, `tesla`) plus shuffle button (`换个主题`). Updates `html[data-theme-preset]` and persists `localStorage.themePreset`.
- **Reader mode**: `@quartz-community/reader-mode` button (`aria-label="阅读模式"`) toggles `html[reader-mode]` (`on` / `off`) and inline persistence script in `quartz/components/Head.tsx` saves `localStorage["reader-mode"]`.

## Deterministic Coverage

- `tests/e2e/theme-and-reading.e2e.ts`:
  - Emulating `colorScheme: "light"`, toggling `暗色模式` switches `html[saved-theme]` to `dark` and persists across `browser.reload()`.
  - Switching `主题预设` to `Vercel` updates `html[data-theme-preset="vercel"]` and `localStorage.themePreset`, persisting across `browser.reload()`.
  - Toggling `阅读模式` sets `html[reader-mode="on"]` and `localStorage["reader-mode"]="true"`, persisting across `browser.reload()`.

## Explore Charters

1. **Theme presets across light & dark modes (visual contrast check)**:
   `Starting at /, switch through Linear, Vercel, Notion, and Claude theme presets in both light and dark modes, navigate to an article with callouts and code blocks, and report illegible contrast, clipped toolbars, or lost preferences on reload.`
2. **Reader mode & reading tools (article ergonomics check)**:
   `Starting at /🍀-花园导览/🧰-本库指南/🧰-本库使用指南, toggle Reader mode, adjust text size (正文字号), save the note to 稍后读, navigate to another note, and report layout glitches or lost reading state.`
