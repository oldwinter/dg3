import { beforeEach, describe, test } from "@e2e-dev/web"
import { expect } from "e2e"
import { openHydratedPage, stubThirdPartyResources } from "./helpers.ts"

describe("dg3 search", { tags: ["search"] }, () => {
  const galleryTitle = "🖼️ 精选知识画布画廊"

  beforeEach(async ({ browser }) => {
    await stubThirdPartyResources(browser)
  })

  test("opens the search modal and displays matching notes for a query", async ({
    app,
    browser,
    screen,
  }) => {
    await openHydratedPage(app, browser, "/")
    // Search binds its trigger listener only after FlexSearch indexes contentIndex.json
    // and mounts `.search-layout .results-container`.
    await browser.locator(".search-layout .results-container").waitFor({ state: "attached" })
    const searchTrigger = screen.getByRole("button", "搜索")

    await searchTrigger.tap()
    const searchInput = screen.getByPlaceholder("搜索内容...")
    await searchInput.waitFor()
    await searchInput.fill("精选知识画布画廊")

    const galleryCard = browser
      .locator(".results-container .result-card")
      .filter({ has: screen.getByRole("heading", galleryTitle) })
    await expect(searchTrigger).toHaveAttribute("aria-expanded", "true")
    await expect(galleryCard).toBeVisible()
    await expect(screen.getByRole("status")).toContainText("显示")
  })

  test("navigates to a note when selecting a search result", async ({ app, browser, screen }) => {
    await openHydratedPage(app, browser, "/")
    await browser.locator(".search-layout .results-container").waitFor({ state: "attached" })
    await screen.getByRole("button", "搜索").tap()
    const searchInput = screen.getByPlaceholder("搜索内容...")
    await searchInput.waitFor()
    await searchInput.fill("精选知识画布画廊")
    const galleryCard = browser
      .locator(".results-container .result-card")
      .filter({ has: screen.getByRole("heading", galleryTitle) })
    await galleryCard.waitFor()

    await galleryCard.tap()

    await expect(browser).toHaveTitle(galleryTitle)
    await expect(screen.getByRole("heading", galleryTitle, { level: 1 })).toBeVisible()
  })

  test("shows empty state feedback when a search query matches no notes", async ({
    app,
    browser,
    screen,
  }) => {
    await openHydratedPage(app, browser, "/")
    await browser.locator(".search-layout .results-container").waitFor({ state: "attached" })
    await screen.getByRole("button", "搜索").tap()
    const searchInput = screen.getByPlaceholder("搜索内容...")
    await searchInput.waitFor()

    await searchInput.fill("zzzz-no-such-dg3-note-99999")

    await expect(screen.getByRole("heading", "没有找到相关笔记")).toBeVisible()
    await expect(screen.getByText("换个关键词试试？")).toBeVisible()
    await expect(screen.getByRole("status")).toHaveText("没有找到相关笔记")
  })
})
