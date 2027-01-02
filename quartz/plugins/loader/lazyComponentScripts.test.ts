import assert from "node:assert/strict"
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import path from "node:path"
import test, { afterEach, describe } from "node:test"
import { transform as esbuildTransform } from "esbuild"
import { ComponentRegistry } from "../../components/registry"
import { QuartzComponent, QuartzComponentConstructor } from "../../components/types"
import { LazyComponentChunks } from "../emitters/lazyComponentChunks"
import {
  PIXI_DEV_CDN_URL,
  PIXI_MIN_CDN_URL,
  buildLazyGraphStub,
  buildLazySearchStub,
  buildMobileDeferredExplorerScript,
  clearLazyChunks,
  decorateExternalComponent,
  getLazyChunks,
  resolveLazyChunkUrl,
  rewriteGraphPixiCdnUrl,
} from "./lazyComponentScripts"

afterEach(() => {
  clearLazyChunks()
})

describe("lazyComponentScripts (#09 Graph/Search/Explorer optimization)", () => {
  test("rewrites unminified PixiJS CDN URL to pixi.min.js", () => {
    const before = `const s = "${PIXI_DEV_CDN_URL}"; console.log(s);`
    const after = rewriteGraphPixiCdnUrl(before)
    assert.ok(after.includes(PIXI_MIN_CDN_URL))
    assert.ok(!after.includes(PIXI_DEV_CDN_URL))
  })

  test("resolves lazy chunk URLs consistently across v5 prod, serve, PR #73, and subpath topologies", () => {
    const file = "lazy-graph-12345678.js"
    assert.equal(
      resolveLazyChunkUrl("https://garden.oldwinter.top/static/scripts/script-3-aaaa.js", file),
      "https://garden.oldwinter.top/static/scripts/lazy-graph-12345678.js",
    )
    assert.equal(
      resolveLazyChunkUrl("https://host.test/dg3/static/scripts/script-3-aaaa.js", file),
      "https://host.test/dg3/static/scripts/lazy-graph-12345678.js",
    )
    assert.equal(
      resolveLazyChunkUrl("http://localhost:8080/postscript.js", file),
      "http://localhost:8080/static/scripts/lazy-graph-12345678.js",
    )
    assert.equal(
      resolveLazyChunkUrl("https://garden.oldwinter.top/postscript-abcd1234.js", file),
      "https://garden.oldwinter.top/static/scripts/lazy-graph-12345678.js",
    )
    assert.equal(
      resolveLazyChunkUrl("https://host.test/dg3/postscript-abcd1234.js?v=1", file),
      "https://host.test/dg3/static/scripts/lazy-graph-12345678.js",
    )
  })

  test("generated Graph, Search, and Explorer stubs compile cleanly inside joinScripts IIFE wrapper", async () => {
    const stubs = [
      buildLazyGraphStub("lazy-graph-a1b2c3d4.js"),
      buildLazySearchStub("lazy-search-e5f6a7b8.js"),
      buildMobileDeferredExplorerScript("console.log('explorer');"),
    ]
    for (const stub of stubs) {
      const wrapped = `(function () {${stub}})();`
      const result = await esbuildTransform(wrapped, { minify: true })
      assert.ok(result.code.length > 0)
    }
  })

  test("decorateExternalComponent splits Graph and Search into lazy chunks and preserves registry deduplication", () => {
    const graphCtor: QuartzComponentConstructor = () => {
      const c = (() => null) as unknown as QuartzComponent
      c.displayName = "Graph"
      c.afterDOMLoaded = `console.log("${PIXI_DEV_CDN_URL}");`
      return c
    }
    const searchCtor: QuartzComponentConstructor = () => {
      const c = (() => null) as unknown as QuartzComponent
      c.displayName = "Search"
      c.afterDOMLoaded = `document.addEventListener("nav", () => {});`
      return c
    }
    const explorerCtor: QuartzComponentConstructor = () => {
      const c = (() => null) as unknown as QuartzComponent
      c.displayName = "Explorer"
      c.afterDOMLoaded = ["console.log('exp1');", "console.log('exp2');"]
      return c
    }
    const otherCtor: QuartzComponentConstructor = () => {
      const c = (() => null) as unknown as QuartzComponent
      c.displayName = "Footer"
      return c
    }

    const wrappedGraph = decorateExternalComponent("@quartz-community/graph", "Graph", graphCtor)
    const wrappedSearch = decorateExternalComponent(
      "@quartz-community/search",
      "Search",
      searchCtor,
    )
    const wrappedExplorer = decorateExternalComponent(
      "@quartz-community/explorer",
      "Explorer",
      explorerCtor,
    )
    const wrappedOther = decorateExternalComponent("@quartz-community/footer", "Footer", otherCtor)

    assert.equal(wrappedOther, otherCtor)
    assert.equal("displayName" in wrappedGraph, false)
    assert.equal("displayName" in wrappedSearch, false)

    const registry = new ComponentRegistry()
    registry.register("@quartz-community/graph/Graph", wrappedGraph, "@quartz-community/graph")
    registry.register("Graph", wrappedGraph, "@quartz-community/graph")
    registry.register("@quartz-community/graph", wrappedGraph, "@quartz-community/graph")
    registry.register("@quartz-community/search/Search", wrappedSearch, "@quartz-community/search")
    registry.register(
      "@quartz-community/explorer/Explorer",
      wrappedExplorer,
      "@quartz-community/explorer",
    )

    const components = registry.getAllComponents()
    assert.equal(components.length, 3)

    const graphInstance = components.find((c) => c.displayName === "Graph")!
    const searchInstance = components.find((c) => c.displayName === "Search")!
    const explorerInstance = components.find((c) => c.displayName === "Explorer")!

    assert.equal(typeof graphInstance.afterDOMLoaded, "string")
    assert.match(graphInstance.afterDOMLoaded as string, /IntersectionObserver/)
    assert.doesNotMatch(graphInstance.afterDOMLoaded as string, /pixi\.js/)

    assert.equal(typeof searchInstance.afterDOMLoaded, "string")
    assert.match(searchInstance.afterDOMLoaded as string, /search-button/)

    assert.equal(typeof explorerInstance.afterDOMLoaded, "string")
    assert.match(explorerInstance.afterDOMLoaded as string, /min-width: 801px/)

    const chunks = getLazyChunks()
    assert.equal(chunks.size, 2)
    const graphChunk = [...chunks.entries()].find(([k]) => k.startsWith("lazy-graph-"))
    const searchChunk = [...chunks.entries()].find(([k]) => k.startsWith("lazy-search-"))
    assert.ok(graphChunk)
    assert.ok(searchChunk)
    assert.match(graphChunk[1], /pixi\.min\.js/)
    assert.doesNotMatch(graphChunk[1], /\/pixi\.js"/)
    assert.match(searchChunk[1], /export function init\(\)/)
  })

  test("LazyComponentChunks emitter writes minified ESM chunks into static/scripts/", async () => {
    const graphCtor: QuartzComponentConstructor = () => {
      const c = (() => null) as unknown as QuartzComponent
      c.afterDOMLoaded = `const x = "${PIXI_DEV_CDN_URL}"; window.__graphLoaded = x;`
      return c
    }
    const wrapped = decorateExternalComponent("@quartz-community/graph", "Graph", graphCtor)
    wrapped(undefined)

    const outDir = mkdtempSync(path.join(tmpdir(), "dg3-lazy-chunks-"))
    try {
      const emitter = LazyComponentChunks()
      const ctx = { argv: { output: outDir } } as any
      const emitted: string[] = []
      const gen = emitter.emit(ctx, [], { css: [], js: [], additionalHead: [] })
      if (Symbol.asyncIterator in gen) {
        for await (const fp of gen) {
          emitted.push(fp)
        }
      }
      assert.equal(emitted.length, 1)
      assert.match(emitted[0].replaceAll("\\", "/"), /static\/scripts\/lazy-graph-[0-9a-f]{8}\.js$/)
      assert.ok(existsSync(emitted[0]))
      const diskCode = readFileSync(emitted[0], "utf8")
      assert.match(diskCode, /export\{.*init\}/)
      assert.match(diskCode, /pixi\.min\.js/)
    } finally {
      rmSync(outDir, { recursive: true, force: true })
    }
  })

  test("ComponentRegistry uses monotonic ctor IDs so setOptionOverrides cannot cause cache collisions", () => {
    const registry = new ComponentRegistry()
    const CtorA: QuartzComponentConstructor = () => {
      const c = (() => null) as unknown as QuartzComponent
      c.displayName = "A"
      return c
    }
    const CtorB: QuartzComponentConstructor = () => {
      const c = (() => null) as unknown as QuartzComponent
      c.displayName = "B"
      return c
    }

    const instA1 = registry.instantiate(CtorA)
    assert.equal(instA1.displayName, "A")
    registry.setOptionOverrides("any-plugin", { flag: true })
    const instB = registry.instantiate(CtorB)
    const instA2 = registry.instantiate(CtorA)
    assert.equal(instB.displayName, "B")
    assert.equal(instA2.displayName, "A")
    assert.notStrictEqual(instA2, instB)
  })
})
