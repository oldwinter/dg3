# Feature: Search Modal & Local FlexSearch Index

## Scope & Implementation

- **Plugin**: `@quartz-community/search` configured in `quartz.config.yaml` (`position: left`, `group: toolbar`, `locale: zh-CN`).
- **Index source**: `public/static/contentIndex.json` (503 indexed entries across notes, folders, tags, and canvases).
- **Hydration contract**: Search asynchronously fetches `contentIndex.json` and builds its FlexSearch index before mounting `.search-layout .results-container` and binding click/keyboard listeners on `.search-button` (`aria-label="搜索"`).
- **Empty-state & accessibility feedback**: `quartz/components/scripts/searchEmptyState.ts` localizes `.result-card.no-match` (`没有找到相关笔记` / `换个关键词试试？`) and maintains an ARIA live region (`role="status"`, `.search-result-status`) announcing result counts (`显示 {count} 条结果`) or empty results.

## Deterministic Coverage

- `tests/e2e/search.e2e.ts`:
  - Clicking `搜索` opens the modal (`aria-expanded="true"`), querying `精选知识画布画廊` displays the matching `🖼️ 精选知识画布画廊` result card and updates `role="status"` with a count summary.
  - Selecting the matching result card navigates cleanly to `🖼️ 精选知识画布画廊` and updates the document title and H1.
  - Querying an unmatched term renders heading `没有找到相关笔记`, hint `换个关键词试试？`, and updates `role="status"` to `没有找到相关笔记`.

## Explore Charters

1. **Bilingual & tag search quality (search edge cases)**:
   `Starting at /, open the search modal, test Chinese queries (知识管理, 画布), English queries (Obsidian, Canvas), #tag queries (#canvas), and nonsense queries; report missing results, stuck previews, or keyboard navigation issues.`
2. **Keyboard-only search flow (accessibility check)**:
   `Starting at /, open search with Ctrl+K, type a query, move through results with ArrowDown/ArrowUp, open a result with Enter, and dismiss search with Escape; report focus traps or broken shortcuts.`
