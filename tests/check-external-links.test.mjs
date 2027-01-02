import assert from "node:assert/strict"
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs"
import http from "node:http"
import { tmpdir } from "node:os"
import { dirname, join } from "node:path"
import test, { describe } from "node:test"
import {
  checkLinks,
  externalLinks,
  publicAddress,
  status,
} from "../scripts/check-external-links.mjs"

function makeOutputFixture(t) {
  const root = mkdtempSync(join(tmpdir(), "dg3-ext-links-"))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  const put = (relPath, content) => {
    const full = join(root, relPath)
    mkdirSync(dirname(full), { recursive: true })
    writeFileSync(full, content, "utf8")
  }
  return { root, put }
}

describe("publicAddress", () => {
  test("accepts valid routable public IPv4 addresses", () => {
    for (const ip of [
      "1.1.1.1",
      "8.8.8.8",
      "93.184.216.34",
      "100.128.0.1",
      "172.32.0.1",
      "192.0.3.1",
    ]) {
      assert.equal(publicAddress(ip), true, `expected ${ip} to be accepted as public IPv4`)
    }
  })

  test("blocks private, loopback, link-local, multicast, IANA special-purpose, and IPv6 addresses", () => {
    for (const ip of [
      "0.0.0.0",
      "10.0.0.1",
      "100.64.0.1",
      "100.127.255.254",
      "127.0.0.1",
      "169.254.169.254",
      "172.16.0.1",
      "172.31.255.255",
      "192.0.0.1",
      "192.0.2.1",
      "192.88.99.1",
      "192.168.1.1",
      "198.18.0.1",
      "198.19.255.255",
      "198.51.100.1",
      "203.0.113.1",
      "224.0.0.1",
      "255.255.255.255",
      "::1",
      "2001:db8::1",
      "::ffff:127.0.0.1",
      "not-an-ip",
    ]) {
      assert.equal(publicAddress(ip), false, `expected ${ip} to be blocked`)
    }
  })
})

describe("externalLinks", () => {
  test("extracts trimmed external links, skips malformed URLs, self-links, and .html directories", (t) => {
    const { root, put } = makeOutputFixture(t)
    mkdirSync(join(root, "weird.html"), { recursive: true })
    put(
      "notes/page.html",
      [
        '<a href=" https://example.org/trimmed#sec ">Trimmed</a>',
        '<a href="https://[invalid-host">Broken URL syntax</a>',
        '<a href="http://">Empty host</a>',
        '<a href="https://garden.oldwinter.top/self">Self</a>',
        '<img src="//cdn.example.org/pic.png">',
      ].join("\n"),
    )

    const urls = externalLinks(root)
    assert.deepEqual([...urls.keys()].sort(), [
      "https://cdn.example.org/pic.png",
      "https://example.org/trimmed",
    ])
    assert.equal(urls.get("https://example.org/trimmed").file, "notes/page.html")
  })
})

describe("status and checkLinks (offline mock HTTP server)", () => {
  test("blocks SSRF-prone URLs before DNS lookup", async () => {
    let lookups = 0
    const fakeLookup = async () => {
      lookups++
      return { address: "93.184.216.34" }
    }

    for (const raw of [
      "ftp://example.org/file",
      "https://user:pass@example.org/",
      "https://example.org:8443/",
      "https://1.1.1.1/",
      "https://intranet/admin",
      "https://printer.local/",
      "https://metadata.internal/",
      "https://app.localhost/",
    ]) {
      const code = await status(new URL(raw), 0, { lookup: fakeLookup })
      assert.equal(code, 0, `expected ${raw} to be blocked with 0`)
    }
    assert.equal(lookups, 0)
  })

  test("blocks DNS answers resolving to private or IANA special-purpose IPv4 addresses", async () => {
    for (const ip of ["127.0.0.1", "169.254.169.254", "192.0.2.10"]) {
      const code = await status(new URL("https://example.org/check"), 0, {
        lookup: async () => ({ address: ip }),
        get: () => {
          throw new Error("should not perform HTTP request to blocked IP")
        },
      })
      assert.equal(code, 0)
    }
  })

  test("follows redirects up to 5 hops, caps >5 hops, and treats 3xx without Location as unverified", async (t) => {
    const server = http.createServer((req, res) => {
      if (req.url === "/ok") {
        res.writeHead(200)
        res.end("ok")
      } else if (req.url === "/missing") {
        res.writeHead(404)
        res.end("not found")
      } else if (req.url === "/gone") {
        res.writeHead(410)
        res.end("gone")
      } else if (req.url === "/redir-2") {
        res.writeHead(301, { Location: "/redir-1" })
        res.end()
      } else if (req.url === "/redir-1") {
        res.writeHead(302, { Location: "/ok" })
        res.end()
      } else if (req.url === "/loop") {
        res.writeHead(302, { Location: "/loop" })
        res.end()
      } else if (req.url === "/orphan-301") {
        res.writeHead(301)
        res.end()
      } else {
        res.writeHead(503)
        res.end()
      }
    })
    await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve))
    t.after(() => new Promise((resolve) => server.close(resolve)))

    const { port } = server.address()
    const base = `http://127.0.0.1:${port}`
    const localDeps = {
      allowPrivateTarget: true,
      lookup: async () => ({ address: "127.0.0.1" }),
    }

    assert.equal(await status(new URL(`${base}/redir-2`), 0, localDeps), 200)
    assert.equal(await status(new URL(`${base}/loop`), 0, localDeps), 0)
    assert.equal(await status(new URL(`${base}/orphan-301`), 0, localDeps), 301)

    const urls = new Map([
      [`${base}/ok`, { file: "a.html", line: 1 }],
      [`${base}/redir-2`, { file: "a.html", line: 2 }],
      [`${base}/missing`, { file: "a.html", line: 3 }],
      [`${base}/gone`, { file: "a.html", line: 4 }],
      [`${base}/orphan-301`, { file: "a.html", line: 5 }],
      [`${base}/loop`, { file: "a.html", line: 6 }],
      [`${base}/flaky`, { file: "a.html", line: 7 }],
    ])

    const summary = await checkLinks(urls, (url) => status(url, 0, localDeps))
    assert.equal(summary.total, 7)
    assert.equal(summary.broken.length, 2)
    assert.deepEqual(summary.broken.map((b) => b.code).sort(), [404, 410])
    // orphan-301 (301 without Location), loop (0), and flaky (503) are all unverified.
    assert.equal(summary.unverified, 3)
  })
})
