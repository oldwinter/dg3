import assert from "node:assert"
import { mkdirSync, mkdtempSync, readFileSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import path, { join } from "node:path"
import { readFile } from "node:fs/promises"
import test, { describe } from "node:test"
import { fileURLToPath, pathToFileURL } from "node:url"
import esbuild from "esbuild"
import { sassPlugin } from "esbuild-sass-plugin"
import { resolveBuildTheme } from "../../util/themePresets"
import type { BuildCtx } from "../../util/ctx"
import type { StaticResources } from "../../util/resources"

describe("componentResources", () => {
  test("includes reader controls before SPA navigation is initialized", () => {
    // Given
    const emitterPath = new URL("./componentResources.ts", import.meta.url)

    // When
    const source = readFile(emitterPath, "utf8")

    // Then
    return source.then((contents) => {
      const progressIndex = contents.indexOf(
        "componentResources.afterDOMLoaded.push(readingProgressScript)",
      )
      const backToTopIndex = contents.indexOf(
        "componentResources.afterDOMLoaded.push(backToTopScript)",
      )
      const headingPermalinksIndex = contents.indexOf(
        "componentResources.afterDOMLoaded.push(headingPermalinksScript)",
      )
      const quoteLinkIndex = contents.indexOf(
        "componentResources.afterDOMLoaded.push(quoteLinkScript)",
      )
      const quoteLinkStyleIndex = contents.indexOf("componentResources.css.push(quoteLinkStyle)")
      const spaBranchIndex = contents.indexOf("if (cfg.enableSPA)")

      assert.notEqual(progressIndex, -1)
      assert.notEqual(backToTopIndex, -1)
      assert.notEqual(headingPermalinksIndex, -1)
      assert.notEqual(quoteLinkIndex, -1)
      assert.notEqual(quoteLinkStyleIndex, -1)
      assert.ok(progressIndex < spaBranchIndex)
      assert.ok(backToTopIndex < spaBranchIndex)
      assert.ok(headingPermalinksIndex < spaBranchIndex)
      assert.ok(quoteLinkIndex < spaBranchIndex)
      assert.ok(quoteLinkStyleIndex < spaBranchIndex)
    })
  })

  test("includes read later when SPA navigation is disabled", () => {
    // Given
    const emitterPath = new URL("./componentResources.ts", import.meta.url)

    // When
    const source = readFile(emitterPath, "utf8")

    // Then
    return source.then((contents) => {
      const readLaterIndex = contents.indexOf(
        "componentResources.afterDOMLoaded.push(readLaterScript)",
      )
      const readLaterStyleIndex = contents.indexOf("componentResources.css.push(readLaterStyle)")
      const spaBranchIndex = contents.indexOf("if (cfg.enableSPA)")

      assert.notEqual(readLaterIndex, -1)
      assert.notEqual(readLaterStyleIndex, -1)
      assert.ok(readLaterIndex < spaBranchIndex)
      assert.ok(readLaterStyleIndex < spaBranchIndex)
    })
  })

  test("includes resume reading when SPA navigation is disabled", () => {
    // Given
    const emitterPath = new URL("./componentResources.ts", import.meta.url)

    // When
    const source = readFile(emitterPath, "utf8")

    // Then
    return source.then((contents) => {
      const resumeIndex = contents.indexOf(
        "componentResources.afterDOMLoaded.push(resumeReadingScript)",
      )
      const resumeStyleIndex = contents.indexOf("componentResources.css.push(resumeReadingStyle)")
      const spaBranchIndex = contents.indexOf("if (cfg.enableSPA)")

      assert.notEqual(resumeIndex, -1)
      assert.notEqual(resumeStyleIndex, -1)
      assert.ok(resumeIndex < spaBranchIndex)
      assert.ok(resumeStyleIndex < spaBranchIndex)
    })
  })

  test("includes the mobile outline when SPA navigation is disabled", () => {
    const emitterPath = new URL("./componentResources.ts", import.meta.url)
    const source = readFile(emitterPath, "utf8")

    return source.then((contents) => {
      const scriptIndex = contents.indexOf(
        "componentResources.afterDOMLoaded.push(mobileOutlineScript)",
      )
      const styleIndex = contents.indexOf("componentResources.css.push(mobileOutlineStyle)")
      const spaBranchIndex = contents.indexOf("if (cfg.enableSPA)")

      assert.notEqual(scriptIndex, -1)
      assert.notEqual(styleIndex, -1)
      assert.ok(scriptIndex < spaBranchIndex)
      assert.ok(styleIndex < spaBranchIndex)
    })
  })

  test("includes random wander when SPA navigation is disabled", () => {
    // Given
    const emitterPath = new URL("./componentResources.ts", import.meta.url)

    // When
    const source = readFile(emitterPath, "utf8")

    // Then
    return source.then((contents) => {
      const randomWanderIndex = contents.indexOf(
        "componentResources.afterDOMLoaded.push(randomWanderScript)",
      )
      const randomWanderStyleIndex = contents.indexOf(
        "componentResources.css.push(randomWanderStyle)",
      )
      const spaBranchIndex = contents.indexOf("if (cfg.enableSPA)")

      assert.notEqual(randomWanderIndex, -1)
      assert.notEqual(randomWanderStyleIndex, -1)
      assert.ok(randomWanderIndex < spaBranchIndex)
      assert.ok(randomWanderStyleIndex < spaBranchIndex)
    })
  })

  test("includes note sharing when SPA navigation is disabled", () => {
    const emitterPath = new URL("./componentResources.ts", import.meta.url)
    const source = readFile(emitterPath, "utf8")

    return source.then((contents) => {
      const noteShareIndex = contents.indexOf(
        "componentResources.afterDOMLoaded.push(noteShareScript)",
      )
      const noteShareStyleIndex = contents.indexOf("componentResources.css.push(noteShareStyle)")
      const spaBranchIndex = contents.indexOf("if (cfg.enableSPA)")

      assert.notEqual(noteShareIndex, -1)
      assert.notEqual(noteShareStyleIndex, -1)
      assert.ok(noteShareIndex < spaBranchIndex)
      assert.ok(noteShareStyleIndex < spaBranchIndex)
    })
  })

  test("includes local-link wander when SPA navigation is disabled", () => {
    const emitterPath = new URL("./componentResources.ts", import.meta.url)
    const source = readFile(emitterPath, "utf8")

    return source.then((contents) => {
      const scriptIndex = contents.indexOf(
        "componentResources.afterDOMLoaded.push(localLinkWanderScript)",
      )
      const styleIndex = contents.indexOf("componentResources.css.push(localLinkWanderStyle)")
      const spaBranchIndex = contents.indexOf("if (cfg.enableSPA)")

      assert.notEqual(scriptIndex, -1)
      assert.notEqual(styleIndex, -1)
      assert.ok(scriptIndex < spaBranchIndex)
      assert.ok(styleIndex < spaBranchIndex)
    })
  })

  test("includes wide-content scroll cues when SPA navigation is disabled", () => {
    const emitterPath = new URL("./componentResources.ts", import.meta.url)
    const source = readFile(emitterPath, "utf8")

    return source.then((contents) => {
      const scriptIndex = contents.indexOf(
        "componentResources.afterDOMLoaded.push(wideContentScrollScript)",
      )
      const styleIndex = contents.indexOf("componentResources.css.push(wideContentScrollStyle)")
      const spaBranchIndex = contents.indexOf("if (cfg.enableSPA)")

      assert.notEqual(scriptIndex, -1)
      assert.notEqual(styleIndex, -1)
      assert.ok(scriptIndex < spaBranchIndex)
      assert.ok(styleIndex < spaBranchIndex)
    })
  })

  test("includes search feedback when SPA navigation is disabled", () => {
    const emitterPath = new URL("./componentResources.ts", import.meta.url)
    const source = readFile(emitterPath, "utf8")

    return source.then((contents) => {
      const scriptIndex = contents.indexOf(
        "componentResources.afterDOMLoaded.push(searchEmptyStateScript)",
      )
      const styleIndex = contents.indexOf("componentResources.css.push(searchFeedbackStyle)")
      const spaBranchIndex = contents.indexOf("if (cfg.enableSPA)")

      assert.notEqual(scriptIndex, -1)
      assert.notEqual(styleIndex, -1)
      assert.ok(scriptIndex < spaBranchIndex)
      assert.ok(styleIndex < spaBranchIndex)
    })
  })
  test("includes table Markdown copying when SPA navigation is disabled", () => {
    const emitterPath = new URL("./componentResources.ts", import.meta.url)
    const source = readFile(emitterPath, "utf8")

    return source.then((contents) => {
      const scriptIndex = contents.indexOf(
        "componentResources.afterDOMLoaded.push(tableMarkdownScript)",
      )
      const styleIndex = contents.indexOf("componentResources.css.push(tableMarkdownStyle)")
      const spaBranchIndex = contents.indexOf("if (cfg.enableSPA)")

      assert.notEqual(scriptIndex, -1)
      assert.notEqual(styleIndex, -1)
      assert.ok(scriptIndex < spaBranchIndex)
      assert.ok(styleIndex < spaBranchIndex)
    })
  })

  test("includes code folding when SPA navigation is disabled", () => {
    const emitterPath = new URL("./componentResources.ts", import.meta.url)
    const source = readFile(emitterPath, "utf8")

    return source.then((contents) => {
      const scriptIndex = contents.indexOf(
        "componentResources.afterDOMLoaded.push(codeFoldingScript)",
      )
      const styleIndex = contents.indexOf("componentResources.css.push(codeFoldingStyle)")
      const spaBranchIndex = contents.indexOf("if (cfg.enableSPA)")

      assert.notEqual(scriptIndex, -1)
      assert.notEqual(styleIndex, -1)
      assert.ok(scriptIndex < spaBranchIndex)
      assert.ok(styleIndex < spaBranchIndex)
    })
  })

  test("includes reading comfort before SPA navigation is initialized", () => {
    const emitterPath = new URL("./componentResources.ts", import.meta.url)
    const source = readFile(emitterPath, "utf8")

    return source.then((contents) => {
      const bootstrapIndex = contents.indexOf(
        "componentResources.beforeDOMLoaded.push(readingComfortBootstrapScript)",
      )
      const scriptIndex = contents.indexOf(
        "componentResources.afterDOMLoaded.push(readingComfortScript)",
      )
      const styleIndex = contents.indexOf("componentResources.css.push(readingComfortStyle)")
      const spaBranchIndex = contents.indexOf("if (cfg.enableSPA)")

      assert.notEqual(bootstrapIndex, -1)
      assert.notEqual(scriptIndex, -1)
      assert.notEqual(styleIndex, -1)
      assert.ok(bootstrapIndex < spaBranchIndex)
      assert.ok(scriptIndex < spaBranchIndex)
      assert.ok(styleIndex < spaBranchIndex)
    })
  })

  test("includes the reading trail when SPA navigation is disabled", () => {
    const emitterPath = new URL("./componentResources.ts", import.meta.url)
    const source = readFile(emitterPath, "utf8")

    return source.then((contents) => {
      const scriptIndex = contents.indexOf(
        "componentResources.afterDOMLoaded.push(readingTrailScript)",
      )
      const styleIndex = contents.indexOf("componentResources.css.push(readingTrailStyle)")
      const spaBranchIndex = contents.indexOf("if (cfg.enableSPA)")

      assert.notEqual(scriptIndex, -1)
      assert.notEqual(styleIndex, -1)
      assert.ok(scriptIndex < spaBranchIndex)
      assert.ok(styleIndex < spaBranchIndex)
    })
  })

  test("emits a single consolidated CSS file and single minified postscript in production mode", async (t) => {
    const tmpRoot = mkdtempSync(join(tmpdir(), "dg3-comp-res-"))
    const cacheDir = fileURLToPath(new URL("../../.quartz-cache", import.meta.url))
    mkdirSync(cacheDir, { recursive: true })
    const bundlePath = join(cacheDir, `componentResources.test.${process.pid}.${Date.now()}.mjs`)
    t.after(() => {
      rmSync(tmpRoot, { recursive: true, force: true })
      rmSync(bundlePath, { force: true })
    })
    const outDir = join(tmpRoot, "public")
    const entryPath = fileURLToPath(new URL("./componentResources.ts", import.meta.url))

    await esbuild.build({
      entryPoints: [entryPath],
      outfile: bundlePath,
      bundle: true,
      platform: "node",
      format: "esm",
      packages: "external",
      plugins: [
        sassPlugin({ type: "css-text", cssImports: true }),
        {
          name: "inline-script-loader",
          setup(build) {
            build.onLoad({ filter: /\.inline\.(ts|js)$/ }, async (args) => {
              let text = await readFile(args.path, "utf8")
              text = text.replace("export default", "").replace("export", "")
              const transpiled = await esbuild.build({
                stdin: {
                  contents: text,
                  loader: "ts",
                  resolveDir: path.dirname(args.path),
                  sourcefile: args.path,
                },
                write: false,
                bundle: true,
                minify: true,
                platform: "browser",
                format: "esm",
              })
              return { contents: transpiled.outputFiles[0].text, loader: "text" }
            })
          },
        },
      ],
    })

    const { ComponentResources } = (await import(pathToFileURL(bundlePath).href)) as {
      ComponentResources: () => {
        emit: (
          ctx: BuildCtx,
          content: unknown[],
          resources: StaticResources,
        ) => AsyncGenerator<string> | Promise<string[]>
      }
    }

    const ctx = {
      argv: { output: outDir, serve: false },
      cfg: {
        configuration: {
          pageTitle: "Test Garden",
          baseUrl: "garden.oldwinter.top",
          enableSPA: false,
          enablePopovers: true,
          analytics: null,
          theme: resolveBuildTheme({}),
        },
        plugins: {
          emitters: [],
          transformers: [],
          filters: [],
          pageTypes: [],
        },
      },
    } as unknown as BuildCtx

    const resources: StaticResources = {
      css: [{ content: '@charset "UTF-8"; .plugin-inline { color: red; }', inline: true }],
      js: [
        { script: "window.__pluginHook = 1;", loadTime: "afterDOMReady", contentType: "inline" },
      ],
      additionalHead: [],
    }

    const plugin = ComponentResources()
    const emitted: string[] = []
    const stream = plugin.emit(ctx, [], resources)
    if (Symbol.asyncIterator in stream) {
      for await (const fp of stream) {
        emitted.push(fp.replaceAll("\\", "/"))
      }
    } else {
      emitted.push(...(await stream).map((fp) => fp.replaceAll("\\", "/")))
    }

    const cssFiles = emitted.filter((f) => f.endsWith(".css"))
    const scriptChunks = emitted.filter((f) => f.includes("static/scripts/script-"))
    assert.equal(
      cssFiles.length,
      1,
      `expected 1 consolidated CSS file, got: ${cssFiles.join(", ")}`,
    )
    assert.equal(
      scriptChunks.length,
      0,
      "production build must not split postscript into script-* chunks",
    )
    assert.equal(ctx.componentCssMap?.size, 0)
    assert.equal(ctx.extractedInlineResources?.get(resources.css[0].content), "")

    const cssText = readFileSync(cssFiles[0], "utf8")
    assert.ok(cssText.includes(".plugin-inline"))
    assert.doesNotMatch(cssText, /@charset/i)

    const prescriptPath = join(outDir, ctx.hashedResourceNames!["prescript.js"])
    const postscriptPath = join(outDir, ctx.hashedResourceNames!["postscript.js"])
    const prescriptText = readFileSync(prescriptPath, "utf8")
    const postscriptText = readFileSync(postscriptPath, "utf8")
    assert.doesNotThrow(() => new Function(prescriptText))
    assert.doesNotThrow(() => new Function(postscriptText))
    assert.match(prescriptText, /data-async-stylesheet/)
    assert.match(prescriptText, /reader-mode/)
  })
})
