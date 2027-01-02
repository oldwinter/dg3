import assert from "node:assert/strict"
import { existsSync, mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import path from "node:path"
import test, { describe } from "node:test"
import { write, resolveSafeOutputPath } from "./helpers"
import { Assets } from "./assets"
import { getCondition } from "../loader/conditions"
import { buildLayoutForEntries } from "../loader/config-loader"
import { componentRegistry } from "../../components/registry"
import { QuartzComponent } from "../../components/types"
import { fetchCanonical } from "../../components/scripts/util"
import { randomWanderHref } from "../../components/scripts/randomWander"
import { matchesIgnorePatterns } from "../../util/glob"
import { FilePath, FullSlug } from "../../util/path"

describe("Emitter output containment and symlink escape guards", () => {
  test("write() rejects traversal slugs such as tags/../../escaped", async () => {
    const root = mkdtempSync(path.join(tmpdir(), "dg3-write-sec-"))
    const outDir = path.join(root, "public")
    mkdirSync(outDir, { recursive: true })
    try {
      const ctx = { argv: { output: outDir } } as any
      await assert.rejects(
        () =>
          write({
            ctx,
            slug: "tags/../../escaped" as FullSlug,
            ext: ".html",
            content: "pwned",
          }),
        /Refusing to write outside output directory/,
      )
      assert.equal(existsSync(path.join(root, "escaped.html")), false)
      assert.throws(() => resolveSafeOutputPath(outDir, "ok\0bad.html"))

      const written = await write({
        ctx,
        slug: "notes/hello" as FullSlug,
        ext: ".html",
        content: "<html>ok</html>",
      })
      assert.ok(existsSync(written))
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  })

  test("Assets emitter rejects escaping symlinks and ignores missing files on delete", async () => {
    const root = mkdtempSync(path.join(tmpdir(), "dg3-assets-sec-"))
    const contentDir = path.join(root, "content")
    const outDir = path.join(root, "public")
    const secretFile = path.join(root, "secret.txt")
    mkdirSync(contentDir, { recursive: true })
    mkdirSync(outDir, { recursive: true })
    writeFileSync(secretFile, "top-secret")

    try {
      const ctx = {
        argv: { directory: contentDir, output: outDir },
        cfg: { configuration: { ignorePatterns: [] }, plugins: { pageTypes: [] } },
      } as any
      const emitter = Assets()

      // Deleting an already-removed asset must not throw ENOENT
      const deleteGen = emitter.partialEmit!(ctx, [], { css: [], js: [], additionalHead: [] }, [
        { type: "delete", path: "gone.png" as FilePath },
      ])
      if (deleteGen && Symbol.asyncIterator in deleteGen) {
        for await (const _ of deleteGen) {
          // drain
        }
      }

      // Escaping symlink test (skip only if OS denies creating file symlinks)
      const linkPath = path.join(contentDir, "escape.txt")
      let symlinkCreated = false
      try {
        symlinkSync(secretFile, linkPath)
        symlinkCreated = true
      } catch {
        symlinkCreated = false
      }
      if (symlinkCreated) {
        const addGen = emitter.partialEmit!(ctx, [], { css: [], js: [], additionalHead: [] }, [
          { type: "add", path: "escape.txt" as FilePath },
        ])
        await assert.rejects(async () => {
          if (addGen && Symbol.asyncIterator in addGen) {
            for await (const _ of addGen) {
              // drain
            }
          }
        }, /Refusing to follow symlink escaping/)
        assert.equal(existsSync(path.join(outDir, "escape.txt")), false)
      }
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  })
})

describe("Prototype-lookup guards in conditions and layout config-loader", () => {
  test("getCondition returns undefined for Object.prototype property names", () => {
    assert.equal(getCondition("toString"), undefined)
    assert.equal(getCondition("constructor"), undefined)
    assert.equal(getCondition("__proto__"), undefined)
    assert.equal(typeof getCondition("not-index"), "function")
  })

  test("buildLayoutForEntries ignores Object.prototype keys in position and group", () => {
    componentRegistry.clear()
    try {
      const comp = (() => null) as unknown as QuartzComponent
      comp.displayName = "Comp"
      componentRegistry.register("comp", comp, "test")

      const result = buildLayoutForEntries(
        [
          {
            source: "comp",
            enabled: true,
            options: {},
            layout: { position: "constructor" as any, priority: 10 },
          },
          {
            source: "comp",
            enabled: true,
            options: {},
            layout: { position: "left", priority: 10, group: "toString" },
          },
        ],
        {},
      )
      assert.equal(result.left?.length, 1)
    } finally {
      componentRegistry.clear()
    }
  })
})

describe("Client script security (fetchCanonical, randomWanderHref) & watch ignorePatterns", () => {
  test("fetchCanonical follows same-origin http(s) canonical redirects but blocks data: and cross-origin URLs", async () => {
    const origFetch = globalThis.fetch
    const calls: string[] = []
    try {
      globalThis.fetch = (async (input: string | URL | Request) => {
        const url = String(input)
        calls.push(url)
        if (url.endsWith("/data-redirect")) {
          return new Response('<link rel="canonical" href="data:text/html,<h1>pwn</h1>">', {
            headers: { "content-type": "text/html" },
          })
        }
        if (url.endsWith("/cross-origin")) {
          return new Response('<link rel="canonical" href="https://evil.example/payload">', {
            headers: { "content-type": "text/html" },
          })
        }
        if (url.endsWith("/same-origin")) {
          return new Response('<link rel="canonical" href="/real-page">', {
            headers: { "content-type": "text/html" },
          })
        }
        return new Response("ok", { headers: { "content-type": "text/html" } })
      }) as typeof fetch

      await fetchCanonical(new URL("https://site.example/data-redirect"))
      assert.deepEqual(calls, ["https://site.example/data-redirect"])

      calls.length = 0
      await fetchCanonical(new URL("https://site.example/cross-origin"))
      assert.deepEqual(calls, ["https://site.example/cross-origin"])

      calls.length = 0
      await fetchCanonical(new URL("https://site.example/same-origin"))
      assert.deepEqual(calls, [
        "https://site.example/same-origin",
        "https://site.example/real-page",
      ])
    } finally {
      globalThis.fetch = origFetch
    }
  })

  test("randomWanderHref normalizes root basePath '/' to single leading slash", () => {
    assert.equal(randomWanderHref("/", "Cards/Delight"), "/Cards/Delight")
    assert.equal(randomWanderHref("///", "Cards/Delight"), "/Cards/Delight")
    assert.equal(randomWanderHref("/garden/", "Cards/Delight"), "/garden/Cards/Delight")
  })

  test("matchesIgnorePatterns blocks directory names, dotfiles, and nested private folders in watch mode", () => {
    const patterns = ["private", ".obsidian", "**/secrets重要/**"]
    assert.equal(matchesIgnorePatterns("private/secret.md", patterns), true)
    assert.equal(matchesIgnorePatterns("nested/private/secret.md", patterns), true)
    assert.equal(matchesIgnorePatterns(".obsidian/workspace.json", patterns), true)
    assert.equal(matchesIgnorePatterns(".hidden/secrets重要/note.md", patterns), true)
    assert.equal(matchesIgnorePatterns(".git/config", patterns), true)
    assert.equal(matchesIgnorePatterns("Spaces/Published/note.md", patterns), false)
  })
})
