import assert from "node:assert/strict"
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs"
import { tmpdir } from "node:os"
import { dirname, join } from "node:path"
import test, { describe } from "node:test"
import { buildGarden } from "../scripts/build-garden.mjs"

function makeGardenFixture(t) {
  const root = mkdtempSync(join(tmpdir(), "dg3-build-garden-"))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  const put = (relPath, content) => {
    const full = join(root, relPath)
    mkdirSync(dirname(full), { recursive: true })
    writeFileSync(full, content, "utf8")
  }
  const contentDir = join(root, "content")
  const outputDir = join(root, "public")
  const stagePrefix = join(root, "garden-stage-")
  const allowlistPath = join(root, "canvas-allowlist.json")
  put("canvas-allowlist.json", JSON.stringify({ version: 1, canvases: [] }))
  put("content/AboutTheGarden.md", "---\npublish: true\n---\nWelcome to the garden")
  put("content/Notes/topic.md", "---\npublish: true\n---\nA public note")
  return { root, contentDir, outputDir, stagePrefix, allowlistPath, put }
}

describe("buildGarden", () => {
  test("stages homepage without mutating content/, strips richContent, and cleans up stage dir", (t) => {
    const { root, contentDir, outputDir, stagePrefix, allowlistPath, put } = makeGardenFixture(t)
    let stagedHasIndex = false
    let stagedHasAbout = true

    const result = buildGarden({
      contentDir,
      outputDir,
      stagePrefix,
      allowlistPath,
      requireAllAllowlisted: false,
      log: () => {},
      logError: () => {},
      runQuartz: (stage, out) => {
        stagedHasIndex = existsSync(join(stage, "index.md"))
        stagedHasAbout = existsSync(join(stage, "AboutTheGarden.md"))
        put(
          "public/index.html",
          '<!DOCTYPE html><html><body><article><a href="./notes/topic">ok</a><a href="./missing-note" class="internal broken">gone</a></article></body></html>',
        )
        put(
          "public/notes/topic.html",
          "<!DOCTYPE html><html><body><article>Topic</article></body></html>",
        )
        put(
          "public/index.xml",
          "<rss><channel><item><description><![CDATA[<p>Full RSS HTML</p>]]></description></item></channel></rss>",
        )
        put(
          "public/static/contentIndex.json",
          JSON.stringify({
            index: {
              filePath: "index.md",
              slug: "index",
              links: ["notes/topic", "missing-note"],
              content: "Welcome",
              richContent: "&lt;p&gt;Heavy HTML&lt;/p&gt;",
            },
            "notes/topic": {
              filePath: "Notes/topic.md",
              slug: "notes/topic",
              links: [],
              content: "Topic",
              richContent: "&lt;p&gt;Topic HTML&lt;/p&gt;",
            },
          }),
        )
        assert.equal(out, outputDir)
        return { status: 0 }
      },
    })

    assert.equal(result.exitCode, 0)
    assert.equal(stagedHasIndex, true)
    assert.equal(stagedHasAbout, false)
    // Original content/ must remain untouched.
    assert.equal(existsSync(join(contentDir, "AboutTheGarden.md")), true)
    assert.equal(existsSync(join(contentDir, "index.md")), false)
    // Stage directory must be cleaned up.
    const leftoverStages = readdirSync(root).filter((name) => name.startsWith("garden-stage-"))
    assert.deepEqual(leftoverStages, [])
    // Dead internal links degraded & richContent stripped from contentIndex.json while RSS stays intact.
    assert.equal(result.degraded.degradedLinks, 1)
    assert.equal(result.degraded.deadIndexLinksRemoved, 1)
    assert.equal(result.degraded.richContentStripped, 2)
    const cleanedIndex = JSON.parse(
      readFileSync(join(outputDir, "static/contentIndex.json"), "utf8"),
    )
    assert.equal(cleanedIndex.index.richContent, undefined)
    assert.deepEqual(cleanedIndex.index.links, ["notes/topic"])
    assert.match(readFileSync(join(outputDir, "index.xml"), "utf8"), /Full RSS HTML/)
  })

  test("aborts on conflicting content/index.md and cleans up stage directory", (t) => {
    const { root, contentDir, outputDir, stagePrefix, allowlistPath, put } = makeGardenFixture(t)
    put("content/index.md", "---\npublish: true\n---\nDuplicate homepage")

    assert.throws(
      () =>
        buildGarden({
          contentDir,
          outputDir,
          stagePrefix,
          allowlistPath,
          requireAllAllowlisted: false,
          log: () => {},
          runQuartz: () => {
            throw new Error("should not invoke quartz on conflicting homepage")
          },
        }),
      /Conflicting garden homepage/,
    )

    const leftoverStages = readdirSync(root).filter((name) => name.startsWith("garden-stage-"))
    assert.deepEqual(leftoverStages, [])
    assert.equal(existsSync(join(contentDir, "AboutTheGarden.md")), true)
  })

  test("propagates non-zero Quartz exit status, skips link degradation, and removes stage dir", (t) => {
    const { root, contentDir, outputDir, stagePrefix, allowlistPath } = makeGardenFixture(t)
    let degradeCalled = false

    const result = buildGarden({
      contentDir,
      outputDir,
      stagePrefix,
      allowlistPath,
      requireAllAllowlisted: false,
      log: () => {},
      logError: () => {},
      runQuartz: () => ({ status: 2 }),
      degrade: () => {
        degradeCalled = true
        return {
          degradedLinks: 0,
          filesModified: 0,
          fixedValidBrokenLinks: 0,
          deadIndexLinksRemoved: 0,
        }
      },
    })

    assert.equal(result.exitCode, 2)
    assert.equal(result.degraded, null)
    assert.equal(degradeCalled, false)
    assert.deepEqual(
      readdirSync(root).filter((name) => name.startsWith("garden-stage-")),
      [],
    )
  })

  test("reports spawn errors and termination signals instead of failing silently", (t) => {
    const { root, contentDir, outputDir, stagePrefix, allowlistPath } = makeGardenFixture(t)
    const errors = []

    const spawnErrResult = buildGarden({
      contentDir,
      outputDir,
      stagePrefix,
      allowlistPath,
      requireAllAllowlisted: false,
      log: () => {},
      logError: (msg) => errors.push(msg),
      runQuartz: () => ({ status: null, error: new Error("ENOENT node") }),
    })
    assert.equal(spawnErrResult.exitCode, 1)
    assert.match(errors[0], /failed to start.*ENOENT/)

    const signalResult = buildGarden({
      contentDir,
      outputDir,
      stagePrefix,
      allowlistPath,
      requireAllAllowlisted: false,
      log: () => {},
      logError: (msg) => errors.push(msg),
      runQuartz: () => ({ status: null, signal: "SIGKILL" }),
    })
    assert.equal(signalResult.exitCode, 1)
    assert.match(errors[1], /SIGKILL/)
    assert.deepEqual(
      readdirSync(root).filter((name) => name.startsWith("garden-stage-")),
      [],
    )
  })
})
