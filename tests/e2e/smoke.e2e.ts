import { beforeEach, describe, test } from "@e2e-dev/web"
import { expect } from "e2e"
import {
  installRuntimeErrorTracker,
  openHydratedPage,
  readRuntimeErrors,
  stubThirdPartyResources,
} from "./helpers.ts"

describe("dg3 smoke", { tags: ["smoke"] }, () => {
  beforeEach(async ({ browser }) => {
    await stubThirdPartyResources(browser)
    await installRuntimeErrorTracker(browser)
  })

  test("renders the homepage title and core garden navigation without runtime errors", async ({
    app,
    browser,
    screen,
  }) => {
    await openHydratedPage(app, browser, "/")
    await screen.getByRole("heading", "AboutTheGarden", { level: 1 }).waitFor()

    await expect(browser).toHaveTitle("AboutTheGarden")
    await expect(screen.getByRole("heading", "AboutTheGarden", { level: 1 })).toBeVisible()
    await expect(screen.getByRole("link", "🌱 oldwinterの数字花园")).toBeVisible()
    await expect(screen.getByRole("link", "🧰 本库使用指南")).toBeVisible()
    await expect(screen.getByRole("link", "🖼️ 精选知识画布画廊（19 张交互画布）")).toBeVisible()
    await expect(screen.getByRole("button", "搜索")).toBeVisible()
    expect(await readRuntimeErrors(browser)).toEqual([])
  })

  test("renders the 404 page with a return-home link for unknown routes", async ({
    app,
    browser,
    screen,
  }) => {
    await openHydratedPage(app, browser, "/nonexistent-dg3-e2e-route-check")
    await screen.getByRole("heading", "404", { level: 1 }).waitFor()

    await expect(browser).toHaveTitle("无法找到")
    await expect(screen.getByRole("heading", "404", { level: 1 })).toBeVisible()
    await expect(screen.getByText("私有笔记或笔记不存在。")).toBeVisible()
    await expect(screen.getByRole("link", "返回首页")).toBeVisible()
    expect(await readRuntimeErrors(browser)).toEqual([])
  })
})
