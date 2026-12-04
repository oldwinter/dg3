const RFC3986_PATH_SEGMENT_TOKEN = /%[0-9A-Fa-f]{2}|[A-Za-z0-9\-._~!$&'()*+,;=:@]|[\s\S]/gu
const RFC3986_PCHAR_PATTERN = /^[A-Za-z0-9\-._~!$&'()*+,;=:@]$/
const PERCENT_ENCODED_TRIPLET_PATTERN = /^%[0-9A-Fa-f]{2}$/

const utf8Encoder = new TextEncoder()

/**
 * Percent-encode a single URL path segment according to RFC 3986 `pchar`
 * without double-encoding valid existing `%XX` triplets.
 */
export function encodeUrlPathSegment(segment: string): string {
  return segment.replace(RFC3986_PATH_SEGMENT_TOKEN, (token) => {
    if (PERCENT_ENCODED_TRIPLET_PATTERN.test(token)) {
      return token.toUpperCase()
    }
    if (RFC3986_PCHAR_PATTERN.test(token)) {
      return token
    }

    return Array.from(utf8Encoder.encode(token))
      .map((byte) => `%${byte.toString(16).toUpperCase().padStart(2, "0")}`)
      .join("")
  })
}

/**
 * Normalize an absolute URL used in HTML `<meta>` tags (such as `og:image`,
 * `twitter:image`, `og:url`, and `twitter:url`) so every path segment is
 * strictly RFC 3986 percent-encoded and pure ASCII while preserving scheme,
 * host, `/` path separators, query string, fragment, and existing `%XX` escapes.
 */
export function encodeMetaUrl(rawUrl: string): string {
  let parsed: URL
  try {
    parsed = new URL(rawUrl)
  } catch {
    return rawUrl
  }

  parsed.pathname = parsed.pathname.split("/").map(encodeUrlPathSegment).join("/")
  return parsed.href
}
