import assert from "node:assert/strict"
import fs from "node:fs/promises"
import os from "node:os"
import path from "node:path"
import test, { describe } from "node:test"
import sharp from "sharp"
import { CustomOgImages } from "@quartz-community/og-image"
import { resolveBuildTheme } from "../util/themePresets"
import { encodeMetaUrl } from "../util/metaUrl"
import { getFontSpecificationName } from "../util/theme"

const REQUIRED_SIMPLIFIED_CJK_CHARS =
  "花园导览提示这里持续迭代中阅读小贴士欢迎来交流讨论数字花园开源年月日の"

function getOpenTypeCmapGlyphId(ttf: Buffer, codePoint: number): number {
  const numTables = ttf.readUInt16BE(4)
  let cmapOffset = -1

  for (let i = 0; i < numTables; i++) {
    const tableRecordOffset = 12 + i * 16
    if (ttf.toString("ascii", tableRecordOffset, tableRecordOffset + 4) === "cmap") {
      cmapOffset = ttf.readUInt32BE(tableRecordOffset + 8)
      break
    }
  }

  if (cmapOffset === -1) return 0

  const numSubtables = ttf.readUInt16BE(cmapOffset + 2)
  let format12Offset = -1
  let format4Offset = -1

  for (let i = 0; i < numSubtables; i++) {
    const recordOffset = cmapOffset + 4 + i * 8
    const platformId = ttf.readUInt16BE(recordOffset)
    const encodingId = ttf.readUInt16BE(recordOffset + 2)
    const subtableOffset = cmapOffset + ttf.readUInt32BE(recordOffset + 4)
    const format = ttf.readUInt16BE(subtableOffset)

    if (((platformId === 3 && encodingId === 10) || platformId === 0) && format === 12) {
      format12Offset = subtableOffset
    } else if (((platformId === 3 && encodingId === 1) || platformId === 0) && format === 4) {
      format4Offset = subtableOffset
    }
  }

  if (format12Offset !== -1) {
    const numGroups = ttf.readUInt32BE(format12Offset + 12)
    for (let i = 0; i < numGroups; i++) {
      const groupOffset = format12Offset + 16 + i * 12
      const startCharCode = ttf.readUInt32BE(groupOffset)
      const endCharCode = ttf.readUInt32BE(groupOffset + 4)
      const startGlyphId = ttf.readUInt32BE(groupOffset + 8)
      if (codePoint >= startCharCode && codePoint <= endCharCode) {
        return startGlyphId + (codePoint - startCharCode)
      }
    }
    return 0
  }

  if (format4Offset !== -1 && codePoint <= 0xffff) {
    const segCountX2 = ttf.readUInt16BE(format4Offset + 6)
    const segCount = segCountX2 / 2
    const endCodesOffset = format4Offset + 14
    const startCodesOffset = endCodesOffset + segCountX2 + 2
    const idDeltaOffset = startCodesOffset + segCountX2
    const idRangeOffsetTable = idDeltaOffset + segCountX2

    for (let i = 0; i < segCount; i++) {
      const endCode = ttf.readUInt16BE(endCodesOffset + i * 2)
      const startCode = ttf.readUInt16BE(startCodesOffset + i * 2)
      if (codePoint >= startCode && codePoint <= endCode) {
        const idRangeOffset = ttf.readUInt16BE(idRangeOffsetTable + i * 2)
        const idDelta = ttf.readInt16BE(idDeltaOffset + i * 2)
        if (idRangeOffset === 0) {
          return (codePoint + idDelta) & 0xffff
        }
        const glyphOffset = idRangeOffsetTable + i * 2 + idRangeOffset + (codePoint - startCode) * 2
        const glyphId = ttf.readUInt16BE(glyphOffset)
        return glyphId === 0 ? 0 : (glyphId + idDelta) & 0xffff
      }
    }
  }

  return 0
}

describe("OG image CJK font loading and generation", () => {
  test("loads a Simplified Chinese font covering garden glyphs and emits valid WebP OG images", async () => {
    const theme = resolveBuildTheme({})
    const bodyFontName = getFontSpecificationName(theme.typography.body)
    const bodyWeights =
      typeof theme.typography.body === "string" ? [400] : (theme.typography.body.weights ?? [400])

    const tmpOutputDir = await fs.mkdtemp(path.join(os.tmpdir(), "dg3-og-cjk-"))

    try {
      const plugin = CustomOgImages({})
      const ctx = {
        argv: { output: tmpOutputDir },
        cfg: {
          configuration: {
            baseUrl: "garden.oldwinter.top",
            locale: "zh-CN",
            pageTitleSuffix: "",
            theme,
          },
        },
      }

      const content = [
        [
          {},
          {
            data: {
              slug: "🍀-花园导览/index",
              filePath: "content/🍀 花园导览/🍀 花园导览.md",
              frontmatter: { title: "🍀 花园导览", tags: ["数字花园", "开源"] },
              description: "提示：这里持续迭代中，阅读小贴士：欢迎来交流讨论，2025年7月7日。",
              text: "花园中我挖了很多坑，也有不少种子还在萌芽阶段。",
              defaultDateType: "modified",
              dates: { modified: new Date("2025-07-07") },
            },
          },
        ],
        [
          {},
          {
            data: {
              slug: "index",
              filePath: "content/index.md",
              frontmatter: { title: "AboutTheGarden", tags: [] },
              description:
                "hello 👋，我是 oldwinter ❄️，这里是一座全开放式、每日更新的数字花园，欢迎来交流讨论。",
              text: "hello 👋，我是 oldwinter ❄️，数字花园，开源。",
              defaultDateType: "modified",
              dates: { modified: new Date("2024-10-23") },
            },
          },
        ],
      ]

      const emittedFiles: string[] = []
      const emitted = await plugin.emit(ctx as never, content as never, {} as never)
      assert.ok(emitted !== null)
      if (Symbol.asyncIterator in emitted) {
        for await (const file of emitted) {
          emittedFiles.push(file)
        }
      } else {
        emittedFiles.push(...emitted)
      }

      assert.strictEqual(emittedFiles.length, 2)

      // Prove the fetched body TTF fonts exist and contain non-.notdef glyphs for Simplified Chinese
      const fontCacheKeyPrefix = bodyFontName.replaceAll(" ", "+")
      for (const weight of bodyWeights) {
        const cachedFontPath = path.join(
          "quartz",
          ".quartz-cache",
          "fonts",
          `${fontCacheKeyPrefix}-${weight}`,
        )
        const ttf = await fs.readFile(cachedFontPath)
        const missingChars = Array.from(REQUIRED_SIMPLIFIED_CJK_CHARS).filter((char) => {
          const codePoint = char.codePointAt(0)
          return codePoint === undefined || getOpenTypeCmapGlyphId(ttf, codePoint) === 0
        })
        assert.deepStrictEqual(
          missingChars,
          [],
          `Font ${bodyFontName} (weight ${weight}) is missing CJK glyphs: ${missingChars.join("")}`,
        )
      }

      // Verify emitted WebP files match decoded og:image URLs and decode cleanly
      const encodedGuideOgUrl = encodeMetaUrl(
        "https://garden.oldwinter.top/🍀-花园导览/index-og-image.webp",
      )
      const decodedGuideRelPath = decodeURIComponent(new URL(encodedGuideOgUrl).pathname).replace(
        /^\//,
        "",
      )

      for (const relPath of [decodedGuideRelPath, "index-og-image.webp"]) {
        const filePath = path.join(tmpOutputDir, relPath)
        const buffer = await fs.readFile(filePath)
        assert.strictEqual(buffer.toString("ascii", 0, 4), "RIFF")
        assert.strictEqual(buffer.toString("ascii", 8, 12), "WEBP")

        const metadata = await sharp(buffer).metadata()
        assert.strictEqual(metadata.format, "webp")
        assert.strictEqual(metadata.width, 1200)
        assert.strictEqual(metadata.height, 630)
      }
    } finally {
      await fs.rm(tmpOutputDir, { recursive: true, force: true })
    }
  })
})
