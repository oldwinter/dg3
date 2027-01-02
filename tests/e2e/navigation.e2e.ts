import { beforeEach, describe, test } from "@e2e-dev/web"
import { expect } from "e2e"
import { openHydratedPage, stubThirdPartyResources } from "./helpers.ts"

describe("dg3 navigation", { tags: ["navigation"] }, () => {
  beforeEach(async ({ browser }) => {
    await stubThirdPartyResources(browser)
  })

  test("navigates from the homepage to an internal guide note", async ({
    app,
    browser,
    screen,
  }) => {
    await openHydratedPage(app, browser, "/")
    const guideLink = screen.getByRole("link", "🧰 本库使用指南")
    await guideLink.waitFor()

    await guideLink.tap()

    await expect(browser).toHaveTitle("🧰 本库使用指南")
    await expect(screen.getByRole("heading", "🧰 本库使用指南", { level: 1 })).toBeVisible()
    await expect(screen.getByRole("navigation", "breadcrumbs")).toBeVisible()
    await expect(browser.locator(".center > article h2#obsidian使用篇")).toBeVisible()
  })

  test("navigates from the Canvas gallery to an interactive Canvas view", async ({
    app,
    browser,
    screen,
  }) => {
    await openHydratedPage(app, browser, "/🍀-花园导览/🖼️-精选知识画布画廊")
    const roadmapLink = screen.getByRole("link", "AI Agents 学习路线图")
    await roadmapLink.waitFor()

    await roadmapLink.tap()

    await expect(browser).toHaveTitle("AI_Agents_Roadmap")
    await expect(screen.getByRole("button", "Zoom in")).toBeVisible()
    await expect(screen.getByRole("button", "Zoom out")).toBeVisible()
    await expect(screen.getByRole("button", "Toggle sidebar")).toBeVisible()
    await expect(browser.locator('.canvas-stage [data-node-id="node_agent_loop_main"]')).toHaveText(
      "Agent Loop",
    )
  })

  test("collapses the desktop table of contents on an article with headings", async ({
    app,
    browser,
    screen,
  }) => {
    await openHydratedPage(app, browser, "/🍀-花园导览/🖼️-精选知识画布画廊")
    const tocToggle = screen.getByRole("button", "目录")
    await tocToggle.waitFor()

    await tocToggle.tap()

    await expect(tocToggle).toHaveAttribute("aria-expanded", "false")
  })

  test("collapses the desktop explorer sidebar", async ({ app, browser, screen }) => {
    await openHydratedPage(app, browser, "/")
    const explorerToggle = screen.getByRole("button", "探索")
    await screen.getByRole("link", "Atlas").waitFor()

    await explorerToggle.tap()

    await expect(browser).toHaveClass(browser.locator(".explorer"), /\bcollapsed\b/)
    await expect(browser.locator(".explorer")).toHaveAttribute("aria-expanded", "false")
  })
})
