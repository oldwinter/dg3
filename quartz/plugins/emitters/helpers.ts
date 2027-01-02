import path from "path"
import fs from "fs"
import { BuildCtx } from "../../util/ctx"
import { FilePath, FullSlug, joinSegments } from "../../util/path"
import { Readable } from "stream"

type WriteOptions = {
  ctx: BuildCtx
  slug: FullSlug
  ext: `.${string}` | ""
  content: string | Buffer | Readable
}

export function resolveSafeOutputPath(outputDir: string, relativeTarget: string): string {
  if (relativeTarget.includes("\0")) {
    throw new Error(`Refusing to write path containing NUL byte: ${relativeTarget}`)
  }
  const outputRoot = path.resolve(outputDir)
  const resolvedTarget = path.resolve(outputRoot, relativeTarget)
  const rel = path.relative(outputRoot, resolvedTarget)
  if (!rel || rel === "." || rel.startsWith("..") || path.isAbsolute(rel)) {
    throw new Error(`Refusing to write outside output directory "${outputDir}": ${relativeTarget}`)
  }
  return resolvedTarget
}

export const write = async ({ ctx, slug, ext, content }: WriteOptions): Promise<FilePath> => {
  const relativeTarget = slug + ext
  const resolvedPath = resolveSafeOutputPath(ctx.argv.output, relativeTarget)
  const pathToPage = joinSegments(ctx.argv.output, relativeTarget) as FilePath
  const dir = path.dirname(resolvedPath)
  await fs.promises.mkdir(dir, { recursive: true })
  await fs.promises.writeFile(resolvedPath, content)
  return pathToPage
}
