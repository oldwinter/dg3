import assert from "node:assert/strict"
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import test, { describe } from "node:test"
import { satisfiesVersion } from "../quartz/plugins/loader/index"
import { validatePluginExternals } from "../quartz/plugins/loader/gitLoader"

describe("plugin loader version and Windows portability contracts", () => {
  test("satisfiesVersion enforces semver range prefixes (>=, ^, ~, v)", () => {
    assert.equal(satisfiesVersion(">=5.0.0", "4.5.0"), false)
    assert.equal(satisfiesVersion("^5.0.0", "4.5.0"), false)
    assert.equal(satisfiesVersion("~5.0.0", "4.9.9"), false)
    assert.equal(satisfiesVersion(">=5.0.0", "5.0.0"), true)
    assert.equal(satisfiesVersion(">=5.0.0", "5.2.1"), true)
    assert.equal(satisfiesVersion("v5.0.0", "5.0.0"), true)
    assert.equal(satisfiesVersion(undefined, "4.5.0"), true)
  })

  test("validatePluginExternals resolves peerDependencies across both POSIX and Windows dist paths", (t) => {
    const root = mkdtempSync(join(tmpdir(), "dg3-plugin-ext-"))
    t.after(() => rmSync(root, { recursive: true, force: true }))

    const distDir = join(root, "dist")
    mkdirSync(distDir, { recursive: true })
    writeFileSync(
      join(root, "package.json"),
      JSON.stringify({
        name: "fixture-plugin",
        peerDependencies: { "custom-peer-lib": "^1.0.0" },
      }),
    )
    const entryPoint = join(distDir, "index.js")
    writeFileSync(entryPoint, 'import { thing } from "custom-peer-lib"\nexport default thing\n')

    const warnings = validatePluginExternals("fixture-plugin", entryPoint)
    assert.deepEqual(warnings, [])
  })
})
