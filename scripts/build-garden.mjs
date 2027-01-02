import { spawnSync } from "node:child_process"
import { cpSync, existsSync, mkdtempSync, renameSync, rmSync } from "node:fs"
import { join } from "node:path"
import { degradeUnresolvedLinks } from "./degrade-unresolved-links.mjs"
import { checkSource } from "./prepublish-guard.mjs"

function defaultRunQuartz(stage, outputDir) {
  const args = ["--no-deprecation", "quartz/bootstrap-cli.mjs", "build", "-d", stage]
  if (outputDir && outputDir !== "public") {
    args.push("-o", outputDir)
  }
  return spawnSync(process.execPath, args, { stdio: "inherit" })
}

export function buildGarden(options = {}) {
  const {
    contentDir = "content",
    outputDir = "public",
    stagePrefix = "garden-stage-",
    homepageFile = "AboutTheGarden.md",
    requireAllAllowlisted = true,
    allowlistPath,
    stripRichContent = true,
    runQuartz = defaultRunQuartz,
    degrade = degradeUnresolvedLinks,
    verifySource = checkSource,
    log = console.log,
    logError = console.error,
  } = options

  const sourceOpts = {
    requireAllAllowlisted,
    ...(allowlistPath ? { allowlistPath } : {}),
  }

  // Keep the Syncer export untouched. Netlify, Pages and local builds need the
  // same homepage mapping, and a failed build must not leave a renamed source.
  const verified = verifySource(contentDir, sourceOpts)
  log(`Verified ${verified.notes} notes and ${verified.canvases} allowlisted canvases before build`)

  // Quartz honors parent .gitignore rules even when the input is a subdirectory.
  const stage = mkdtempSync(stagePrefix)
  let cleanedUp = false
  const cleanupStage = () => {
    if (cleanedUp) return
    cleanedUp = true
    rmSync(stage, { recursive: true, force: true, maxRetries: 3, retryDelay: 100 })
  }
  const onSignal = (signal) => {
    cleanupStage()
    process.exitCode = signal === "SIGINT" ? 130 : 143
  }
  process.once("SIGINT", onSignal)
  process.once("SIGTERM", onSignal)

  try {
    cpSync(contentDir, stage, { recursive: true, preserveTimestamps: true })
    if (existsSync(join(stage, "index.md"))) throw new Error("Conflicting garden homepage")
    renameSync(join(stage, homepageFile), join(stage, "index.md"))
    verifySource(stage, sourceOpts)

    const result = runQuartz(stage, outputDir)
    if (result.error) {
      logError(`Quartz build process failed to start: ${result.error.message}`)
      return { exitCode: 1, verified, degraded: null }
    }
    if (result.signal) {
      logError(`Quartz build terminated by signal ${result.signal}`)
      return { exitCode: 1, verified, degraded: null }
    }
    if (result.status !== 0) {
      return { exitCode: result.status ?? 1, verified, degraded: null }
    }

    const degraded = degrade(outputDir, { stripRichContent })
    log(
      `Degraded ${degraded.degradedLinks} unresolved internal links across ${degraded.filesModified} HTML files, restored ${degraded.fixedValidBrokenLinks} valid links, cleaned ${degraded.deadIndexLinksRemoved} dead contentIndex links`,
    )
    return { exitCode: 0, verified, degraded }
  } finally {
    process.off("SIGINT", onSignal)
    process.off("SIGTERM", onSignal)
    cleanupStage()
  }
}

if (import.meta.main) {
  const { exitCode } = buildGarden()
  process.exitCode = exitCode
}
