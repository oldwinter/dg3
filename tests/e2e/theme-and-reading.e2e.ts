import { beforeEach, describe, test } from "@e2e-dev/web"
import { expect } from "e2e"
import { openHydratedPage, stubThirdPartyResources } from "./helpers.ts"

describe("dg3 theme and reading preferences", { tags: ["ui"] }, () => {
  beforeEach(async ({ browser }) => {
    await stubThirdPartyResources(browser)
  })

  test("toggles dark mode and persists the selected color scheme across reload", async ({
    app,
    browser,
    screen,
  }) => {
    await browser.emulateMedia({ colorScheme: "light" })
    await openHydratedPage(app, browser, "/")
    const darkModeButton = screen.getByRole("button", "暗色模式")
    await browser.locator('html[saved-theme="light"]').waitFor({ state: "attached" })

    await darkModeButton.tap()
    await browser.locator('html[saved-theme="dark"]').waitFor({ state: "attached" })
    await browser.reload()
    await browser.locator("body.theme-dark").waitFor({ state: "attached" })

    await expect(browser.locator("html")).toHaveAttribute("saved-theme", "dark")
    await expect
      .poll(() => browser.evaluate(() => window.localStorage.getItem("theme")))
      .toBe("dark")
  })

  test("switches the theme preset and persists it across reload", async ({
    app,
    browser,
    screen,
  }) => {
    await openHydratedPage(app, browser, "/")
    const presetSelect = screen.getByLabel("主题预设")
    await presetSelect.waitFor()

    await presetSelect.selectOption("Vercel")
    await browser.locator('html[data-theme-preset="vercel"]').waitFor({ state: "attached" })
    await browser.reload()
    await presetSelect.waitFor()

    await expect(presetSelect).toHaveValue("vercel")
    await expect(browser.locator("html")).toHaveAttribute("data-theme-preset", "vercel")
    await expect
      .poll(() => browser.evaluate(() => window.localStorage.getItem("themePreset")))
      .toBe("vercel")
  })

  test("enables reader mode and persists it across reload", async ({ app, browser, screen }) => {
    await openHydratedPage(app, browser, "/")
    const readerModeButton = screen.getByRole("button", "阅读模式")
    await readerModeButton.waitFor()

    await readerModeButton.tap()
    await browser.locator('html[reader-mode="on"]').waitFor({ state: "attached" })
    await browser.reload()
    await browser.locator('html[reader-mode="on"]').waitFor({ state: "attached" })

    await expect(browser.locator("html")).toHaveAttribute("reader-mode", "on")
    await expect
      .poll(() => browser.evaluate(() => window.localStorage.getItem("reader-mode")))
      .toBe("true")
  })
})
