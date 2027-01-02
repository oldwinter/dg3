import assert from "node:assert/strict"
import test, { describe } from "node:test"
import { h } from "preact"
import { render } from "preact-render-to-string"
import { CustomOgImages } from "@quartz-community/og-image"
import Head from "./Head"
import { QuartzComponentProps } from "./types"
import { FullSlug } from "../util/path"
import { resolveBuildTheme } from "../util/themePresets"
import type { GlobalConfiguration } from "../cfg"
import type { BuildCtx } from "../util/ctx"
import type { StaticResources } from "../util/resources"

const ASCII_URL_PATTERN = /^[\x21-\x7E]+$/

function extractMetaContent(html: string, attr: "property" | "name", key: string): string | null {
  const pattern = new RegExp(`<meta\\s+${attr}="${key}"\\s+content="([^"]*)"`, "i")
  return pattern.exec(html)?.[1] ?? null
}

function makeHeadHtml(options: {
  slug: string
  baseUrl?: string
  filePath?: string
  frontmatter?: Record<string, unknown>
  withCustomOgImages?: boolean
  extraAdditionalHead?: StaticResources["additionalHead"]
  externalResources?: Partial<StaticResources>
}): string {
  const baseUrl = options.baseUrl ?? "garden.oldwinter.top"
  const cfg = {
    pageTitle: "🌱 oldwinterの数字花园",
    pageTitleSuffix: "",
    locale: "zh-CN",
    baseUrl,
    theme: resolveBuildTheme({}),
  } as GlobalConfiguration

  const ogPlugin = options.withCustomOgImages ? CustomOgImages({}) : null
  const ctx = {
    cfg: {
      configuration: cfg,
      plugins: {
        emitters: ogPlugin ? [ogPlugin] : [],
        transformers: [],
        filters: [],
        pageTypes: [],
      },
    },
  } as unknown as BuildCtx

  const ogResources = ogPlugin?.externalResources?.(ctx)
  const additionalHead: StaticResources["additionalHead"] = [
    ...(ogResources?.additionalHead ?? []),
    ...(options.extraAdditionalHead ?? []),
  ]

  const Component = Head()
  const props = {
    cfg,
    ctx,
    fileData: {
      slug: options.slug as FullSlug,
      filePath: options.filePath,
      frontmatter: {
        title: "🍀 花园导览",
        ...options.frontmatter,
      },
      description: "花园导览描述",
    },
    externalResources: {
      css: options.externalResources?.css ?? [],
      js: options.externalResources?.js ?? [],
      additionalHead,
    },
  } as unknown as QuartzComponentProps

  return render(h(Component, props))
}

describe("Head meta URL percent-encoding", () => {
  test("percent-encodes og:image, og:image:url, twitter:image, og:url, and twitter:url for emoji + CJK slugs", () => {
    const html = makeHeadHtml({
      slug: "🍀-花园导览/index",
      filePath: "content/🍀 花园导览/🍀 花园导览.md",
      withCustomOgImages: true,
    })

    const expectedImageUrl =
      "https://garden.oldwinter.top/%F0%9F%8D%80-%E8%8A%B1%E5%9B%AD%E5%AF%BC%E8%A7%88/index-og-image.webp"
    const expectedPageUrl =
      "https://garden.oldwinter.top/%F0%9F%8D%80-%E8%8A%B1%E5%9B%AD%E5%AF%BC%E8%A7%88/index"

    const ogImage = extractMetaContent(html, "property", "og:image")
    const ogImageUrl = extractMetaContent(html, "property", "og:image:url")
    const twitterImage = extractMetaContent(html, "name", "twitter:image")
    const ogUrl = extractMetaContent(html, "property", "og:url")
    const twitterUrl = extractMetaContent(html, "property", "twitter:url")

    assert.strictEqual(ogImage, expectedImageUrl)
    assert.strictEqual(ogImageUrl, expectedImageUrl)
    assert.strictEqual(twitterImage, expectedImageUrl)
    assert.strictEqual(ogUrl, expectedPageUrl)
    assert.strictEqual(twitterUrl, expectedPageUrl)

    for (const url of [ogImage, ogImageUrl, twitterImage, ogUrl, twitterUrl]) {
      assert.ok(url !== null)
      assert.match(url, ASCII_URL_PATTERN, `meta URL must be pure ASCII: ${url}`)
      assert.doesNotThrow(() => new URL(url))
    }
  })

  test("does not double-encode already-encoded frontmatter socialImage URLs and encodes CJK relative socialImage", () => {
    const alreadyEncoded =
      "https://cdn.example.com/%F0%9F%8D%80-%E8%8A%B1%E5%9B%AD/card.webp?w=1200&q=80"
    const htmlExternal = makeHeadHtml({
      slug: "🍀-花园导览/index",
      filePath: "content/🍀 花园导览/🍀 花园导览.md",
      frontmatter: { socialImage: alreadyEncoded },
      withCustomOgImages: true,
    })

    assert.strictEqual(
      extractMetaContent(htmlExternal, "property", "og:image"),
      alreadyEncoded.replace(/&/g, "&amp;"),
    )

    const htmlRelative = makeHeadHtml({
      slug: "🍀-花园导览/index",
      filePath: "content/🍀 花园导览/🍀 花园导览.md",
      frontmatter: { socialImage: "封面 图.png" },
      withCustomOgImages: true,
    })

    assert.strictEqual(
      extractMetaContent(htmlRelative, "property", "og:image"),
      "https://garden.oldwinter.top/static/%E5%B0%81%E9%9D%A2%20%E5%9B%BE.png",
    )
  })

  test("encodes default og:image and social URLs when CustomOgImages is not active", () => {
    const html = makeHeadHtml({
      slug: "🍀-花园导览/index",
      baseUrl: "garden.oldwinter.top/花园",
      withCustomOgImages: false,
    })

    assert.strictEqual(
      extractMetaContent(html, "property", "og:image"),
      "https://garden.oldwinter.top/%E8%8A%B1%E5%9B%AD/static/og-image.png",
    )
    assert.strictEqual(
      extractMetaContent(html, "property", "og:url"),
      "https://garden.oldwinter.top/%E8%8A%B1%E5%9B%AD/%F0%9F%8D%80-%E8%8A%B1%E5%9B%AD%E5%AF%BC%E8%A7%88/index",
    )
    assert.strictEqual(
      extractMetaContent(html, "property", "twitter:url"),
      "https://garden.oldwinter.top/%E8%8A%B1%E5%9B%AD/%F0%9F%8D%80-%E8%8A%B1%E5%9B%AD%E5%AF%BC%E8%A7%88/index",
    )
  })

  test("loads Google Fonts non-render-blocking with CORS preconnect and modulepreloads postscript", () => {
    const html = makeHeadHtml({
      slug: "index",
      externalResources: {
        css: [{ content: "./index-deadbeef.css" }],
        js: [
          { src: "./prescript-12345678.js", loadTime: "beforeDOMReady", contentType: "external" },
          {
            src: "./postscript-87654321.js",
            loadTime: "afterDOMReady",
            moduleType: "module",
            contentType: "external",
          },
        ],
      },
    })

    assert.match(
      html,
      /<link rel="preconnect" href="https:\/\/fonts\.gstatic\.com" crossorigin="anonymous"/,
    )
    assert.match(
      html,
      /<link rel="stylesheet" href="https:\/\/fonts\.googleapis\.com\/css2[^"]*" media="print" data-async-stylesheet="true" data-persist="true"/,
    )
    assert.match(
      html,
      /<noscript><link rel="stylesheet" href="https:\/\/fonts\.googleapis\.com\/css2/,
    )
    assert.match(html, /<link rel="modulepreload" href="\.\/postscript-87654321\.js"/)
    assert.doesNotMatch(html, /cdnjs\.cloudflare\.com/)
  })
})
