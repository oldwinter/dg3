import type { Browser } from "@e2e-dev/web"
import type { App } from "e2e"

// Stub only external font hosts (slow/blocked on restricted networks) and the unconfigured
// third-party giscus widget (quartz.config.yaml has `provider: giscus, options: {}`, which
// causes live giscus.app 403s and CORS errors against garden.oldwinter.top/static/giscus/*).
// First-party local assets and runtime CDN libs (d3/pixi/katex) stay real.
const STUBBED_THIRD_PARTY_PATTERN =
  /^https?:\/\/(?:fonts\.googleapis\.com|fonts\.gstatic\.com|giscus\.app|garden\.oldwinter\.top)(?:\/|$)/i

export async function stubThirdPartyResources(browser: Browser): Promise<void> {
  await browser.route(STUBBED_THIRD_PARTY_PATTERN, async (route) => {
    const url = route.request.url
    if (/\.css(?:[?#]|$)|fonts\.googleapis\.com/i.test(url)) {
      await route.fulfill({ status: 200, contentType: "text/css", body: "" })
      return
    }
    if (/\.m?js(?:[?#]|$)/i.test(url)) {
      await route.fulfill({ status: 200, contentType: "application/javascript", body: "" })
      return
    }
    await route.fulfill({ status: 204 })
  })
}

export async function openHydratedPage(app: App, browser: Browser, path = "/"): Promise<void> {
  await app.open(path)
  // Quartz v5 binds SPA/search/darkmode/explorer listeners on its async `nav` event,
  // which applies `theme-light` or `theme-dark` to `document.body` and renders `.search-result-status`.
  await browser.locator("body.theme-light, body.theme-dark").waitFor({ state: "attached" })
}

export async function installRuntimeErrorTracker(browser: Browser): Promise<void> {
  await browser.addInitScript(() => {
    const target = window as unknown as { __dg3E2eErrors?: string[] }
    target.__dg3E2eErrors = []

    const pushError = (kind: string, message: string) => {
      target.__dg3E2eErrors?.push(`${kind}: ${message}`)
    }

    window.addEventListener("error", (event) => {
      const detail = event.message || String(event.error ?? "unknown error")
      pushError("pageerror", detail)
    })

    window.addEventListener("unhandledrejection", (event) => {
      const reason =
        event.reason instanceof Error
          ? `${event.reason.name}: ${event.reason.message}`
          : String(event.reason)
      pushError("unhandledrejection", reason)
    })

    const originalConsoleError = console.error.bind(console)
    console.error = (...args: unknown[]) => {
      const rendered = args
        .map((arg) => {
          if (arg instanceof Error) return `${arg.name}: ${arg.message}`
          if (typeof arg === "string") return arg
          try {
            return JSON.stringify(arg)
          } catch {
            return String(arg)
          }
        })
        .join(" ")
      pushError("console.error", rendered)
      originalConsoleError(...args)
    }
  })
}

export async function readRuntimeErrors(browser: Browser): Promise<string[]> {
  return browser.evaluate<string[]>(() => {
    const target = window as unknown as { __dg3E2eErrors?: string[] }
    return Array.isArray(target.__dg3E2eErrors) ? [...target.__dg3E2eErrors] : []
  })
}
