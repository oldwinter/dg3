import { transform as transpile } from "esbuild"
import { FullSlug } from "../../util/path"
import { QuartzEmitterPlugin } from "../types"
import { write } from "./helpers"
import { getLazyChunks } from "../loader/lazyComponentScripts"

export const LazyComponentChunks: QuartzEmitterPlugin = () => {
  return {
    name: "LazyComponentChunks",
    async *emit(ctx) {
      const chunks = getLazyChunks()
      for (const [chunkFile, moduleSource] of chunks.entries()) {
        const slug = `static/scripts/${chunkFile.replace(/\.js$/, "")}` as FullSlug
        const minified = await transpile(moduleSource, {
          minify: true,
          format: "esm",
        })
        yield write({
          ctx,
          slug,
          ext: ".js",
          content: minified.code,
        })
      }
    },
    async *partialEmit() {},
  }
}
