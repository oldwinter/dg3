import assert from "node:assert/strict"
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import path from "node:path"
import test, { describe } from "node:test"
import { fileURLToPath } from "node:url"
import { unified } from "unified"
import remarkParse from "remark-parse"
import remarkRehype from "remark-rehype"
import { toHtml } from "hast-util-to-html"
import { VFile } from "vfile"
import {
  parseGitSource,
  resolvePluginDir,
  resolveSubdirPath,
  validateGitCommit,
  validateGitHttpsUrl,
  validateGitRef,
  validateNpmPackageName,
  validatePluginName,
} from "../quartz/cli/plugin-data.js"
import { buildGitCloneArgs, parseExportsFromDts } from "../quartz/cli/plugin-git-handlers.js"
import { resolveServeRequest } from "../quartz/cli/handlers.js"
import { ObsidianFlavoredMarkdown } from "../external-plugins/obsidian-flavored-markdown/dist/index.js"

const repoRoot = fileURLToPath(new URL("../", import.meta.url))

function readRepoFile(relPath) {
  return readFileSync(path.join(repoRoot, relPath), "utf8")
}

async function renderOfm(markdown, opts = {}, allSlugs = []) {
  const plugin = ObsidianFlavoredMarkdown(opts)
  const ctx = { allSlugs }
  const transformed = plugin.textTransform ? plugin.textTransform(ctx, markdown) : markdown
  const processor = unified().use(remarkParse)
  for (const p of plugin.markdownPlugins(ctx)) {
    if (Array.isArray(p)) {
      processor.use(p[0], ...p.slice(1))
    } else {
      processor.use(p)
    }
  }
  processor.use(remarkRehype, { allowDangerousHtml: true })
  for (const p of plugin.htmlPlugins(ctx)) {
    if (Array.isArray(p)) {
      processor.use(p[0], ...p.slice(1))
    } else {
      processor.use(p)
    }
  }
  const vfile = new VFile({ value: transformed, data: { slug: "test-note", frontmatter: {} } })
  const mdast = processor.parse(vfile)
  const hast = await processor.run(mdast, vfile)
  return { html: toHtml(hast), hast }
}

function hasInjectedAttribute(node) {
  if (!node || typeof node !== "object") return false
  if (
    node.properties &&
    ("dataInjected" in node.properties || "data-injected" in node.properties)
  ) {
    return true
  }
  if (Array.isArray(node.children)) {
    return node.children.some(hasInjectedAttribute)
  }
  return false
}

function hasElementTag(node, tagName) {
  if (!node || typeof node !== "object") return false
  if (node.type === "element" && node.tagName === tagName) return true
  if (Array.isArray(node.children)) {
    return node.children.some((child) => hasElementTag(child, tagName))
  }
  return false
}

describe("GitHub Actions security and CI speed contracts", () => {
  const workflowFiles = readdirSync(path.join(repoRoot, ".github", "workflows")).filter(
    (f) => f.endsWith(".yaml") || f.endsWith(".yml"),
  )

  test("all root workflows declare top-level permissions: {}, SHA-pinned actions, and persist-credentials: false", () => {
    assert.ok(workflowFiles.length >= 6)
    for (const file of workflowFiles) {
      const content = readRepoFile(path.join(".github", "workflows", file))
      assert.match(
        content,
        /^permissions:\s*\{\}/m,
        `${file} must declare top-level permissions: {}`,
      )
      assert.match(content, /^concurrency:/m, `${file} must declare a concurrency group`)

      const usesMatches = [...content.matchAll(/uses:\s*([^\s#]+)/g)]
      for (const [, actionRef] of usesMatches) {
        assert.match(
          actionRef,
          /@[0-9a-f]{40}$/,
          `${file} action ${actionRef} must be pinned to a 40-char commit SHA`,
        )
      }

      const checkoutMatches = [
        ...content.matchAll(
          /uses:\s*actions\/checkout@[^\n]+\n([\s\S]*?)(?=\n\s*-\s|\n\s*\w+:|$)/g,
        ),
      ]
      for (const [block] of checkoutMatches) {
        assert.match(
          block,
          /persist-credentials:\s*false/,
          `${file} actions/checkout must disable persist-credentials`,
        )
      }
    }
  })

  test("ci.yaml uses cross-platform setup-node npm cache, shallow fetch, concurrency, and Linux-only check", () => {
    const ci = readRepoFile(".github/workflows/ci.yaml")
    assert.match(ci, /cache:\s*npm/)
    assert.match(ci, /local-plugins\/theme-switcher\/package-lock\.json/)
    assert.match(ci, /npm_config_audit:\s*"false"/)
    assert.match(ci, /npm_config_fund:\s*"false"/)
    assert.match(ci, /fetch-depth:\s*1/)
    assert.doesNotMatch(ci, /path:\s*~\/\.npm/, "ci.yaml must not use Linux-only ~/.npm cache path")
    assert.doesNotMatch(
      ci,
      /path:\s*\.quartz\/plugins/,
      "ci.yaml should not waste cache roundtrips on local symlinks",
    )
    assert.match(ci, /if:\s*matrix\.os == 'ubuntu-latest'/)
  })

  test("build-preview.yaml scopes pull_request to v5, sets retention-days, and avoids duplicate check", () => {
    const preview = readRepoFile(".github/workflows/build-preview.yaml")
    assert.match(preview, /branches:\s*\n\s*-\s*v5/)
    assert.match(preview, /timeout-minutes:\s*\d+/)
    assert.match(preview, /cache:\s*npm/)
    assert.match(preview, /retention-days:\s*1/)
    assert.doesNotMatch(preview, /npm run check/)
  })

  test("deploy.yaml isolates pages write permissions to deploy job and preserves git history", () => {
    const deploy = readRepoFile(".github/workflows/deploy.yaml")
    const [buildPart, deployPart] = deploy.split("\n  deploy:")
    assert.ok(deployPart, "deploy.yaml must have a deploy job")
    assert.match(buildPart, /runs-on:\s*ubuntu-latest/)
    assert.match(buildPart, /fetch-depth:\s*0/)
    assert.match(buildPart, /contents:\s*read/)
    assert.doesNotMatch(buildPart, /pages:\s*write/)
    assert.doesNotMatch(buildPart, /id-token:\s*write/)
    assert.match(deployPart, /pages:\s*write/)
    assert.match(deployPart, /id-token:\s*write/)
  })

  test("docker-build-push.yaml sets least-privilege permissions and removes floating buildkit:master", () => {
    const dockerWf = readRepoFile(".github/workflows/docker-build-push.yaml")
    assert.match(dockerWf, /packages:\s*write/)
    assert.match(dockerWf, /contents:\s*read/)
    assert.match(dockerWf, /cache-to:\s*type=gha,mode=max/)
    assert.doesNotMatch(dockerWf, /moby\/buildkit:master/)
    assert.doesNotMatch(dockerWf, /setup-qemu-action/)
    assert.doesNotMatch(dockerWf, /cosign-installer/)
  })

  test("deploy-preview.yaml guards workflow_run against fork repositories", () => {
    const deployPreview = readRepoFile(".github/workflows/deploy-preview.yaml")
    assert.match(
      deployPreview,
      /github\.event\.workflow_run\.head_repository\.full_name == github\.repository/,
    )
  })
})

describe("Dockerfile, .dockerignore, and action.sh hardening", () => {
  test(".dockerignore excludes git history, secrets, private folders, and content", () => {
    const lines = readRepoFile(".dockerignore")
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean)
    for (const required of [
      ".git",
      ".env",
      ".env.*",
      "private",
      ".obsidian",
      "content",
      ".quartz-cache",
    ]) {
      assert.ok(lines.includes(required), `.dockerignore must exclude ${required}`)
    }
  })

  test("Dockerfile installs dependencies before copying source and runs as non-root node user", () => {
    const dockerfile = readRepoFile("Dockerfile")
    const pkgCopyIdx = dockerfile.indexOf("COPY package.json")
    const npmCiIdx = dockerfile.indexOf("npm ci")
    const quartzCopyIdx = dockerfile.indexOf("COPY quartz/")
    assert.ok(pkgCopyIdx !== -1 && npmCiIdx > pkgCopyIdx && quartzCopyIdx > npmCiIdx)
    assert.match(dockerfile, /--no-install-recommends/)
    assert.match(dockerfile, /USER node/)
    assert.match(dockerfile, /EXPOSE 8080 3001/)
    assert.match(dockerfile, /"--host", "0\.0\.0\.0"/)
  })

  test("action.sh avoids non-portable sed -ir/-i, supports Quartz v5 custom.scss, and blocks symlinks", () => {
    const action = readRepoFile("action.sh")
    assert.doesNotMatch(action, /\bsed\s+-ir\b/)
    assert.doesNotMatch(action, /\bsed\s+-i\b/)
    assert.match(action, /git clone -c core\.symlinks=false/)
    assert.match(action, /find "\$SOURCE_THEME_DIR" -type l/)
    assert.match(action, /trap 'exit 130' INT/)
    assert.match(action, /trap 'exit 143' TERM/)
    assert.match(action, /variables\\\.scss/)
  })
})

describe("Quartz CLI security (command injection, path traversal, open redirect)", () => {
  test("plugin-git-handlers.js has zero shell exec/execSync invocations", () => {
    const src = readRepoFile("quartz/cli/plugin-git-handlers.js")
    assert.doesNotMatch(src, /\bexecSync\s*\(/)
    assert.doesNotMatch(src, /\bexecAsync\s*\(/)
    assert.match(src, /\bexecFile\b/)
    assert.match(src, /\bexecFileSync\b/)
  })

  test("parseGitSource rejects shell injection, unsafe protocols, flag refs, and traversal names", () => {
    const malicious = [
      "@scope/pkg; echo marker",
      "@scope/pkg && whoami",
      "github:user/repo#main;echo",
      "github:user/repo#--upload-pack=sh",
      "github:../evil/repo",
      "git+file:///etc/passwd",
      "git+ext::sh -c id",
      "git+ssh://git@github.com/a/b.git",
      "https://user:pass@github.com/a/b.git",
      "https://github.com/a/b.git#--upload-pack=x",
      { repo: "https://github.com/a/b.git", name: "../../outside" },
      { repo: "https://github.com/a/b.git", subdir: "../../etc" },
    ]
    for (const input of malicious) {
      assert.throws(
        () => parseGitSource(input),
        `Expected parseGitSource to reject ${JSON.stringify(input)}`,
      )
    }

    assert.deepEqual(parseGitSource("github:oldwinter/demo#v1.2.3"), {
      name: "demo",
      url: "https://github.com/oldwinter/demo.git",
      ref: "v1.2.3",
      subdir: undefined,
    })
    assert.deepEqual(parseGitSource("@quartz-community/graph"), {
      name: "@quartz-community/graph",
      url: "",
      npmPackage: true,
      subdir: undefined,
    })
  })

  test("validators and path containment helpers reject traversal and bad git args", () => {
    const root = mkdtempSync(path.join(tmpdir(), "dg3-cli-sec-"))
    try {
      assert.throws(() => resolvePluginDir("../../marker", root))
      assert.throws(() => resolvePluginDir("a/../../outside", root))
      assert.throws(() => resolvePluginDir("/abs/path", root))
      assert.throws(() => resolveSubdirPath(root, "../../etc"))
      assert.throws(() => resolveSubdirPath(root, "/etc/passwd"))
      assert.throws(() => validatePluginName("bad;name"))
      assert.throws(() => validateNpmPackageName("@a/b;id"))
      assert.throws(() => validateGitRef("--upload-pack=id"))
      assert.throws(() => validateGitRef("main..evil"))
      assert.throws(() => validateGitCommit("abc;id"))
      assert.throws(() => validateGitHttpsUrl("http://example.com/a.git"))

      assert.equal(resolvePluginDir("demo-plugin", root), path.resolve(root, "demo-plugin"))
      assert.equal(
        resolveSubdirPath(root, "packages/plugin"),
        path.resolve(root, "packages", "plugin"),
      )
      assert.equal(validateGitCommit("abcdef1234"), "abcdef1234")
      assert.deepEqual(buildGitCloneArgs("https://github.com/a/b.git", "/tmp/dest", "v5"), [
        "clone",
        "--depth",
        "1",
        "--branch",
        "v5",
        "--",
        "https://github.com/a/b.git",
        "/tmp/dest",
      ])
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  })

  test("parseExportsFromDts ignores injected non-identifier tokens", () => {
    const maliciousDts = `
      export { ValidPlugin, type ValidOptions, evil;process.exit(1), bad() }
      export { AnotherValid as RenamedValid }
    `
    assert.deepEqual(parseExportsFromDts(maliciousDts), [
      "ValidPlugin",
      "type ValidOptions",
      "RenamedValid",
    ])
  })

  test("resolveServeRequest blocks protocol-relative open redirects and traversal oracles", () => {
    const outRoot = mkdtempSync(path.join(tmpdir(), "dg3-serve-sec-"))
    try {
      writeFileSync(path.join(outRoot, "index.html"), "<html>ok</html>")
      mkdirSync(path.join(outRoot, "notes"))
      writeFileSync(path.join(outRoot, "notes", "index.html"), "<html>notes</html>")
      writeFileSync(path.join(outRoot, "about.html"), "<html>about</html>")
      writeFileSync(path.join(outRoot, "中文笔记.html"), "<html>zh</html>")

      // Protocol-relative open redirect attempt: //evil.example/..
      const openRedirect = resolveServeRequest(outRoot, "", "//evil.example/..")
      assert.notEqual(openRedirect.action, "redirect")
      if (openRedirect.location) {
        assert.ok(!openRedirect.location.startsWith("//"))
      }

      // Traversal outside output root
      const traversal = resolveServeRequest(outRoot, "", "/../package.json")
      assert.equal(traversal.action, "serve")

      // Malformed / backslash / CRLF requests rejected with 400
      assert.deepEqual(resolveServeRequest(outRoot, "", "/a\\b"), { action: "bad_request" })
      assert.deepEqual(resolveServeRequest(outRoot, "", "/%E0%A4%A"), { action: "bad_request" })
      assert.deepEqual(resolveServeRequest(outRoot, "", "/ok%0d%0aSet-Cookie:a=1"), {
        action: "bad_request",
      })

      // Valid routes & redirects stay single-slash relative and handle encoded CJK
      assert.deepEqual(resolveServeRequest(outRoot, "", "/notes"), {
        action: "redirect",
        location: "/notes/",
      })
      assert.deepEqual(resolveServeRequest(outRoot, "/dg3", "/about/"), {
        action: "redirect",
        location: "/dg3/about",
      })
      assert.deepEqual(resolveServeRequest(outRoot, "", "/" + encodeURIComponent("中文笔记")), {
        action: "serve",
        url: "/中文笔记",
      })
    } finally {
      rmSync(outRoot, { recursive: true, force: true })
    }
  })
})

describe("Vendored OFM security, ReDoS, and prototype-lookup hardening (live dist/index.js)", () => {
  test("blocks raw HTML/attribute injection across video, SVG, transclude, highlight, broken wikilink, and html embeds", async () => {
    const video = await renderOfm('![v](<x" data-injected="1" .mp4>)')
    assert.equal(hasInjectedAttribute(video.hast), false, `Video attribute breakout: ${video.html}`)
    assert.match(video.html, /&#x22;/)

    const jsVideo = await renderOfm("![v](javascript:alert(1).mp4)")
    assert.doesNotMatch(jsVideo.html, /javascript:/i)

    const svg = await renderOfm('![[icon.svg|alt"></object><span data-injected="1"></span>]]')
    assert.equal(hasInjectedAttribute(svg.hast), false, `SVG tag breakout: ${svg.html}`)
    assert.equal(hasElementTag(svg.hast, "span"), false, `Unexpected <span> element: ${svg.html}`)
    assert.match(svg.html, /&#x22;/)

    const transcludeAlias = await renderOfm('![[note|alias" data-injected="1]]')
    assert.equal(
      hasInjectedAttribute(transcludeAlias.hast),
      false,
      `Transclude alias breakout: ${transcludeAlias.html}`,
    )

    const transcludeHeading = await renderOfm('![[note#head"><span data-injected="1"></span>]]')
    assert.equal(
      hasInjectedAttribute(transcludeHeading.hast),
      false,
      `Transclude heading breakout: ${transcludeHeading.html}`,
    )
    assert.equal(
      hasElementTag(transcludeHeading.hast, "span"),
      false,
      `Unexpected <span> element in transclude: ${transcludeHeading.html}`,
    )

    const highlight = await renderOfm('==<span data-injected="1">hi</span>==')
    assert.equal(hasInjectedAttribute(highlight.hast), false)
    assert.doesNotMatch(highlight.html, /<span[^>]*data-injected/)
    assert.match(highlight.html, /<span class="text-highlight">(?:&lt;|&#x3C;)span data-injected=/)

    const brokenWiki = await renderOfm(
      '[[missing|<span data-injected="1">hi</span>]]',
      { disableBrokenWikilinks: true },
      ["existing"],
    )
    assert.equal(hasInjectedAttribute(brokenWiki.hast), false)
    assert.doesNotMatch(brokenWiki.html, /<span[^>]*data-injected/)
    assert.match(brokenWiki.html, /<a class="internal broken">(?:&lt;|&#x3C;)span data-injected=/)

    const jsWiki = await renderOfm("[[javascript:void(0)|click]] [[  javascript:alert(1)|x]]")
    assert.doesNotMatch(jsWiki.html, /href="javascript:/i)

    const inHtmlEmbed = await renderOfm(
      '<div>==<span data-injected="1">hi</span>== [[javascript:alert(1)|bad]]</div>',
      { enableInHtmlEmbed: true },
    )
    assert.equal(hasInjectedAttribute(inHtmlEmbed.hast), false)
    assert.doesNotMatch(inHtmlEmbed.html, /<span[^>]*data-injected/)
    assert.doesNotMatch(inHtmlEmbed.html, /href="javascript:/i)
  })

  test("does not crash on Object.prototype callout names like constructor or toString", async () => {
    const res = await renderOfm("> [!constructor]\n> body\n\n> [!toString]\n> body2")
    assert.match(res.html, /data-callout="constructor"/)
    assert.match(res.html, /data-callout="tostring"/)
  })

  test("eliminates quadratic ReDoS on crafted callout and image embed inputs", async () => {
    const n = 8000
    const hostileCallout = "> [!" + "a".repeat(n)
    const hostileImage = `![[pic.png|${"1".repeat(n)}a]]`

    const t0 = performance.now()
    await renderOfm(hostileCallout)
    await renderOfm(hostileImage)
    const elapsedMs = performance.now() - t0
    assert.ok(
      elapsedMs < 200,
      `Expected linear-time OFM parsing (<200ms), took ${elapsedMs.toFixed(1)}ms`,
    )

    const normalImg = await renderOfm("![[pic.png|Caption text|300x200]]")
    assert.match(normalImg.html, /width="300"/)
    assert.match(normalImg.html, /height="200"/)
    assert.match(normalImg.html, /alt="Caption text"/)
  })

  test("bundled Mermaid inline script uses strict securityLevel and textContent instead of innerHTML", () => {
    const resources = ObsidianFlavoredMarkdown().externalResources({})
    const mermaidJs = resources.js.find((entry) => entry.script?.includes("mermaid"))
    assert.ok(mermaidJs, "Expected bundled Mermaid inline script")
    assert.match(mermaidJs.script, /securityLevel:\s*"strict"/)
    assert.doesNotMatch(mermaidJs.script, /securityLevel:\s*"loose"/)
    assert.doesNotMatch(mermaidJs.script, /\.innerHTML\s*=/)
    assert.match(mermaidJs.script, /\.textContent\s*=/)
  })
})
