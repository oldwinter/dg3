import { spawnSync } from "node:child_process"
import { existsSync } from "node:fs"
import http from "node:http"
import { extname, join, posix, resolve } from "node:path"
import serveHandler from "serve-handler"

function parseArgs(argv) {
  let host = process.env.HOST ?? "127.0.0.1"
  let port = Number(process.env.PORT ?? "4173")
  let publicDir = process.env.E2E_PUBLIC_DIR ?? "public"
  let forceBuild = process.env.E2E_FORCE_BUILD === "1"

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]
    if (arg === "--port" && argv[i + 1]) {
      port = Number(argv[++i])
    } else if (arg.startsWith("--port=")) {
      port = Number(arg.slice("--port=".length))
    } else if (arg === "--host" && argv[i + 1]) {
      host = argv[++i]
    } else if (arg.startsWith("--host=")) {
      host = arg.slice("--host=".length)
    } else if (arg === "--public" && argv[i + 1]) {
      publicDir = argv[++i]
    } else if (arg.startsWith("--public=")) {
      publicDir = arg.slice("--public=".length)
    } else if (arg === "--build") {
      forceBuild = true
    }
  }

  if (!Number.isInteger(port) || port < 0 || port > 65535) {
    throw new Error(`Invalid port: ${port}`)
  }

  return { host, port, publicDir: resolve(publicDir), forceBuild }
}

function safeDecodePath(rawPath) {
  try {
    return decodeURIComponent(rawPath)
  } catch {
    return rawPath
  }
}

function hasPathTraversal(urlPath) {
  return urlPath.split("/").some((segment) => segment === "..")
}

function ensureBuiltSite(publicDir, forceBuild) {
  if (!forceBuild && existsSync(join(publicDir, "index.html"))) {
    return
  }

  console.log("Building Quartz garden into public/ before starting E2E server...")
  const result = spawnSync(process.execPath, ["scripts/build-garden.mjs"], {
    stdio: "inherit",
  })
  if (result.status !== 0) {
    process.exit(result.status ?? 1)
  }
  if (!existsSync(join(publicDir, "index.html"))) {
    console.error(`Build completed without generating ${join(publicDir, "index.html")}`)
    process.exit(1)
  }
}

const { host, port, publicDir, forceBuild } = parseArgs(process.argv.slice(2))
ensureBuiltSite(publicDir, forceBuild)

const server = http.createServer(async (req, res) => {
  const rawUrl = req.url ?? "/"
  const queryIndex = rawUrl.indexOf("?")
  const rawPath = queryIndex === -1 ? rawUrl : rawUrl.slice(0, queryIndex)
  const querySuffix = queryIndex === -1 ? "" : rawUrl.slice(queryIndex)
  const decodedPath = safeDecodePath(rawPath)

  const redirect = (location) => {
    res.writeHead(302, { Location: location })
    res.end()
  }

  if (!hasPathTraversal(decodedPath)) {
    const relPath = decodedPath.replace(/^\/+/, "")
    if (decodedPath.endsWith("/")) {
      const indexFile = join(publicDir, relPath, "index.html")
      if (!existsSync(indexFile) && relPath.length > 0) {
        const trimmedRel = relPath.slice(0, -1)
        const htmlCandidate =
          extname(trimmedRel) === ""
            ? join(publicDir, `${trimmedRel}.html`)
            : join(publicDir, trimmedRel)
        if (existsSync(htmlCandidate)) {
          return redirect(`${rawPath.slice(0, -1)}${querySuffix}`)
        }
      }
    } else if (relPath.length > 0) {
      const htmlCandidate =
        extname(relPath) === "" ? join(publicDir, `${relPath}.html`) : join(publicDir, relPath)
      const folderIndex = join(publicDir, relPath, "index.html")
      if (!existsSync(htmlCandidate) && existsSync(folderIndex)) {
        const targetPath = posix.join(rawPath, "/")
        return redirect(`${targetPath}${querySuffix}`)
      }
    }
  }

  await serveHandler(req, res, {
    public: publicDir,
    directoryListing: false,
    cleanUrls: true,
    headers: [
      {
        source: "**/*.*",
        headers: [{ key: "Content-Disposition", value: "inline" }],
      },
      {
        source: "**/*.webp",
        headers: [{ key: "Content-Type", value: "image/webp" }],
      },
      {
        source: "**/*.avif",
        headers: [{ key: "Content-Type", value: "image/avif" }],
      },
    ],
  })
})

const shutdown = () => {
  server.close(() => process.exit(0))
  setTimeout(() => process.exit(0), 2_000).unref()
}

process.on("SIGINT", shutdown)
process.on("SIGTERM", shutdown)

server.listen(port, host, () => {
  const address = server.address()
  const actualPort = typeof address === "object" && address ? address.port : port
  console.log(`Serving ${publicDir} at http://${host}:${actualPort}`)
})
