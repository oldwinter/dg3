import assert from "node:assert/strict"
import test, { describe } from "node:test"
import { encodeMetaUrl, encodeUrlPathSegment } from "./metaUrl"

describe("encodeUrlPathSegment", () => {
  test("percent-encodes emoji and CJK characters as uppercase UTF-8 hex", () => {
    assert.strictEqual(
      encodeUrlPathSegment("🍀-花园导览"),
      "%F0%9F%8D%80-%E8%8A%B1%E5%9B%AD%E5%AF%BC%E8%A7%88",
    )
  })

  test("preserves valid existing percent-encoded triplets without double-encoding", () => {
    assert.strictEqual(
      encodeUrlPathSegment("%F0%9F%8D%80-%E8%8A%B1%E5%9B%AD%E5%AF%BC%E8%A7%88"),
      "%F0%9F%8D%80-%E8%8A%B1%E5%9B%AD%E5%AF%BC%E8%A7%88",
    )
    assert.strictEqual(
      encodeUrlPathSegment("%f0%9f%8d%80-花园导览"),
      "%F0%9F%8D%80-%E8%8A%B1%E5%9B%AD%E5%AF%BC%E8%A7%88",
    )
  })

  test("encodes spaces, RFC 3986 non-pchar symbols, and stray percent signs", () => {
    assert.strictEqual(
      encodeUrlPathSegment("cover [1]^|100%-done.png"),
      "cover%20%5B1%5D%5E%7C100%25-done.png",
    )
  })
})

describe("encodeMetaUrl", () => {
  test("encodes emoji and CJK path segments while keeping scheme, host, and slashes intact", () => {
    assert.strictEqual(
      encodeMetaUrl("https://garden.oldwinter.top/🍀-花园导览/index-og-image.webp"),
      "https://garden.oldwinter.top/%F0%9F%8D%80-%E8%8A%B1%E5%9B%AD%E5%AF%BC%E8%A7%88/index-og-image.webp",
    )
    assert.strictEqual(
      encodeMetaUrl("https://garden.oldwinter.top/🍀-花园导览/index"),
      "https://garden.oldwinter.top/%F0%9F%8D%80-%E8%8A%B1%E5%9B%AD%E5%AF%BC%E8%A7%88/index",
    )
  })

  test("is idempotent on already-encoded URLs and produces pure printable ASCII", () => {
    const alreadyEncoded =
      "https://garden.oldwinter.top/%F0%9F%8D%80-%E8%8A%B1%E5%9B%AD%E5%AF%BC%E8%A7%88/index-og-image.webp"
    assert.strictEqual(encodeMetaUrl(alreadyEncoded), alreadyEncoded)

    const mixed =
      "https://garden.oldwinter.top/%F0%9F%8D%80-花园导览/index-og-image.webp?w=1200&tag=中文#节"
    const encoded = encodeMetaUrl(mixed)
    assert.strictEqual(encodeMetaUrl(encoded), encoded)
    assert.match(encoded, /^[\x21-\x7E]+$/)
    assert.strictEqual(
      encoded,
      "https://garden.oldwinter.top/%F0%9F%8D%80-%E8%8A%B1%E5%9B%AD%E5%AF%BC%E8%A7%88/index-og-image.webp?w=1200&tag=%E4%B8%AD%E6%96%87#%E8%8A%82",
    )
  })

  test("preserves plain ASCII URLs, root URLs, and invalid non-URL strings unchanged", () => {
    assert.strictEqual(
      encodeMetaUrl("https://garden.oldwinter.top/index-og-image.webp"),
      "https://garden.oldwinter.top/index-og-image.webp",
    )
    assert.strictEqual(
      encodeMetaUrl("https://garden.oldwinter.top/"),
      "https://garden.oldwinter.top/",
    )
    assert.strictEqual(encodeMetaUrl("not-a-valid-url"), "not-a-valid-url")
  })
})
