import { FilePath, QUARTZ, joinSegments } from "../../util/path"
import { QuartzEmitterPlugin } from "../types"
import fs from "fs"
import path, { dirname } from "path"
import { glob } from "../../util/glob"
import { resolveSafeOutputPath } from "./helpers"

export const Static: QuartzEmitterPlugin = () => ({
  name: "Static",
  async *emit({ argv, cfg }) {
    const staticPath = joinSegments(QUARTZ, "static")
    const staticRoot = await fs.promises.realpath(staticPath)
    const fps = await glob("**", staticPath, cfg.configuration.ignorePatterns)
    const outputStaticPath = resolveSafeOutputPath(argv.output, "static")
    await fs.promises.mkdir(outputStaticPath, { recursive: true })
    for (const fp of fps) {
      const srcCandidate = path.resolve(staticRoot, fp)
      const srcReal = await fs.promises.realpath(srcCandidate)
      const srcRel = path.relative(staticRoot, srcReal)
      if (!srcRel || srcRel === "." || srcRel.startsWith("..") || path.isAbsolute(srcRel)) {
        throw new Error(`Refusing to copy static symlink escaping "${staticPath}": ${fp}`)
      }
      const destResolved = resolveSafeOutputPath(argv.output, joinSegments("static", fp))
      const dest = joinSegments(argv.output, "static", fp) as FilePath
      await fs.promises.mkdir(dirname(destResolved), { recursive: true })
      await fs.promises.copyFile(srcReal, destResolved)
      yield dest
    }
  },
  async *partialEmit() {},
})
