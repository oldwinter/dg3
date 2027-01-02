import { lookup as dnsLookup } from "node:dns/promises"
import { lstatSync, readdirSync, readFileSync } from "node:fs"
import http from "node:http"
import https from "node:https"
import { isIP } from "node:net"
import { join } from "node:path"
import { fromHtml } from "hast-util-from-html"

// Check the rendered links, including images and Markdown reference links.
// Never send cookies or authorization, print URLs, or follow redirects blindly.
export function externalLinks(root = "public") {
  const urls = new Map()
  for (const rawFile of readdirSync(root, { recursive: true })) {
    const file = String(rawFile).replaceAll("\\", "/")
    if (!file.endsWith(".html")) continue
    const fullPath = join(root, rawFile)
    const stat = lstatSync(fullPath)
    if (!stat.isFile()) continue
    const walk = (node) => {
      const value =
        node.tagName === "a"
          ? node.properties?.href
          : node.tagName === "img"
            ? node.properties?.src
            : null
      if (typeof value === "string") {
        const trimmed = value.trim()
        if (/^(?:https?:)?\/\//i.test(trimmed)) {
          try {
            const url = new URL(trimmed, "https://garden.oldwinter.top")
            url.hash = ""
            if (url.hostname !== "garden.oldwinter.top" && !urls.has(url.href)) {
              urls.set(url.href, { file, line: node.position?.start.line })
            }
          } catch {
            // Skip syntactically invalid external hrefs instead of crashing the whole build.
          }
        }
      }
      node.children?.forEach(walk)
    }
    walk(fromHtml(readFileSync(fullPath, "utf8")))
  }
  return urls
}

// Pin the public IPv4 answer on each request, including redirects. Block IP
// literals, local names, non-web ports, IANA special-purpose ranges and links
// with embedded credentials.
export function publicAddress(ip) {
  return (
    isIP(ip) === 4 &&
    !/^(?:0\.|10\.|127\.|169\.254\.|172\.(?:1[6-9]|2\d|3[01])\.|192\.168\.|100\.(?:6[4-9]|[7-9]\d|1[01]\d|12[0-7])\.|192\.0\.0\.|192\.0\.2\.|192\.88\.99\.|198\.1[89]\.|198\.51\.100\.|203\.0\.113\.|(?:22[4-9]|2[3-5]\d)\.)/.test(
      ip,
    )
  )
}

export async function status(url, redirects = 0, deps = {}) {
  const {
    lookup = dnsLookup,
    get = (targetUrl, options, cb) =>
      (targetUrl.protocol === "https:" ? https : http).get(targetUrl, options, cb),
    timeoutMs = 6000,
    allowPrivateTarget = false,
  } = deps

  if (
    redirects > 5 ||
    !["https:", "http:"].includes(url.protocol) ||
    url.username ||
    url.password ||
    (!allowPrivateTarget &&
      (url.port ||
        isIP(url.hostname) ||
        !url.hostname.includes(".") ||
        /\.(?:internal|local|localhost)\.?$/i.test(url.hostname)))
  )
    return 0

  const { address } = await lookup(url.hostname, { family: 4 })
  if (!allowPrivateTarget && !publicAddress(address)) return 0
  const { code, location } = await new Promise((resolve, reject) => {
    const req = get(
      url,
      {
        family: 4,
        agent: false,
        lookup: (_host, _options, done) => done(null, address, 4),
        headers: { "User-Agent": "GardenLinkCheck/1.0" },
        signal: AbortSignal.timeout(timeoutMs),
      },
      (res) => {
        resolve({ code: res.statusCode ?? 0, location: res.headers.location })
        res.destroy()
      },
    )
    req.on("error", reject)
  })
  if (code >= 300 && code < 400 && location) {
    let nextUrl
    try {
      nextUrl = new URL(location, url)
    } catch {
      return 0
    }
    return status(nextUrl, redirects + 1, deps)
  }
  return code
}

export async function checkLinks(urls, probe = status) {
  const pending = urls.entries()
  const broken = []
  let unverified = 0
  async function worker() {
    for (const [href, source] of pending) {
      let code = 0
      try {
        code = await probe(new URL(href))
      } catch {
        // An offline or rate-limited host is not evidence of a missing page.
      }
      if (code === 404 || code === 410) broken.push({ ...source, code })
      else if (code < 200 || code >= 300) unverified++
    }
  }
  await Promise.all(Array.from({ length: 10 }, worker))
  return { total: urls.size, broken, unverified }
}

if (import.meta.main) {
  try {
    const { total, broken, unverified } = await checkLinks(externalLinks())
    console.log("External links", { total, missing: broken.length, unverified })
    for (const { file, line, code } of broken) console.error("HTTP", code, file, "line", line)
    if (broken.length) process.exitCode = 1
  } catch {
    console.error("Publication blocked: could not inspect external links")
    process.exitCode = 1
  }
}
