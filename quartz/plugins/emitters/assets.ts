import { FilePath, joinSegments, slugifyFilePath } from "../../util/path"
import { QuartzEmitterPlugin, QuartzPageTypePluginInstance } from "../types"
import path from "path"
import fs from "fs"
import { glob } from "../../util/glob"
import { Argv, BuildCtx } from "../../util/ctx"
import { QuartzConfig } from "../../cfg"
import { resolveSafeOutputPath } from "./helpers"

async function resolveSafeSourcePath(sourceDir: string, relPath: string): Promise<string> {
  if (relPath.includes("\0")) {
    throw new Error(`Refusing to read path containing NUL byte: ${relPath}`)
  }
  const sourceRoot = await fs.promises.realpath(sourceDir)
  const candidate = path.resolve(sourceRoot, relPath)
  const candidateRel = path.relative(sourceRoot, candidate)
  if (
    !candidateRel ||
    candidateRel === "." ||
    candidateRel.startsWith("..") ||
    path.isAbsolute(candidateRel)
  ) {
    throw new Error(`Refusing to read asset outside source directory "${sourceDir}": ${relPath}`)
  }
  const realCandidate = await fs.promises.realpath(candidate)
  const realRel = path.relative(sourceRoot, realCandidate)
  if (!realRel || realRel === "." || realRel.startsWith("..") || path.isAbsolute(realRel)) {
    throw new Error(`Refusing to follow symlink escaping "${sourceDir}": ${relPath}`)
  }
  return realCandidate
}

function getPageTypeExtensions(ctx: BuildCtx): Set<string> {
  const extensions = new Set<string>()
  const pageTypes = (ctx.cfg.plugins.pageTypes ?? []) as unknown as QuartzPageTypePluginInstance[]
  for (const pt of pageTypes) {
    if (pt.fileExtensions) {
      for (const ext of pt.fileExtensions) {
        extensions.add(ext)
      }
    }
  }
  return extensions
}

const filesToCopy = async (argv: Argv, cfg: QuartzConfig, excludeExtensions: Set<string>) => {
  const excludePatterns = ["**/*.md", ...cfg.configuration.ignorePatterns]
  for (const ext of excludeExtensions) {
    excludePatterns.push(`**/*${ext}`)
  }
  return await glob("**", argv.directory, excludePatterns)
}

const copyFile = async (argv: Argv, fp: FilePath) => {
  const src = await resolveSafeSourcePath(argv.directory, fp)

  const name = slugifyFilePath(fp)
  const resolvedDest = resolveSafeOutputPath(argv.output, name)
  const dest = joinSegments(argv.output, name) as FilePath

  const dir = path.dirname(resolvedDest)
  await fs.promises.mkdir(dir, { recursive: true })

  await fs.promises.copyFile(src, resolvedDest)
  return dest
}

export const Assets: QuartzEmitterPlugin = () => {
  return {
    name: "Assets",
    async *emit(ctx) {
      const excludeExtensions = getPageTypeExtensions(ctx)
      const fps = await filesToCopy(ctx.argv, ctx.cfg, excludeExtensions)
      for (const fp of fps) {
        yield copyFile(ctx.argv, fp)
      }
    },
    async *partialEmit(ctx, _content, _resources, changeEvents) {
      const excludeExtensions = getPageTypeExtensions(ctx)
      for (const changeEvent of changeEvents) {
        const ext = path.extname(changeEvent.path)
        if (ext === ".md" || excludeExtensions.has(ext)) continue

        if (changeEvent.type === "add" || changeEvent.type === "change") {
          yield copyFile(ctx.argv, changeEvent.path)
        } else if (changeEvent.type === "delete") {
          const name = slugifyFilePath(changeEvent.path)
          const resolvedDest = resolveSafeOutputPath(ctx.argv.output, name)
          await fs.promises.rm(resolvedDest, { force: true })
        }
      }
    },
  }
}
