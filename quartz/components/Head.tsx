import { cloneElement, ComponentChildren, VNode } from "preact"
import { i18n } from "../i18n"
import { FullSlug, getFileExtension, joinSegments, pathToRoot } from "../util/path"
import { encodeMetaUrl } from "../util/metaUrl"
import { CSSResourceToStyleElement, JSResourceToScriptElement } from "../util/resources"
import { googleFontHref, googleFontSubsetHref } from "../util/theme"
import { QuartzComponent, QuartzComponentConstructor, QuartzComponentProps } from "./types"
import { unescapeHTML } from "../util/escape"

const URL_META_KEYS = new Set([
  "og:image",
  "og:image:url",
  "og:image:secure_url",
  "twitter:image",
  "og:url",
  "twitter:url",
])

type MetaElementProps = {
  property?: unknown
  name?: unknown
  content?: unknown
  children?: ComponentChildren
}

function isVNodeLike(node: unknown): node is VNode<MetaElementProps> {
  return (
    typeof node === "object" &&
    node !== null &&
    "type" in node &&
    "props" in node &&
    typeof node.props === "object" &&
    node.props !== null
  )
}

/** @internal Exported for testing only. */
export function normalizeHeadMetaUrls(node: ComponentChildren): ComponentChildren {
  if (Array.isArray(node)) {
    return node.map((child) => normalizeHeadMetaUrls(child))
  }

  if (!isVNodeLike(node)) {
    return node
  }

  if (node.type === "meta" && typeof node.props.content === "string") {
    const rawKey =
      typeof node.props.property === "string"
        ? node.props.property
        : typeof node.props.name === "string"
          ? node.props.name
          : ""
    if (URL_META_KEYS.has(rawKey.toLowerCase())) {
      const encoded = encodeMetaUrl(node.props.content)
      if (encoded !== node.props.content) {
        return cloneElement(node, { content: encoded })
      }
    }
    return node
  }

  if (node.props.children !== undefined) {
    return cloneElement(node, { children: normalizeHeadMetaUrls(node.props.children) })
  }

  return node
}

export default (() => {
  const Head: QuartzComponent = ({
    cfg,
    fileData,
    externalResources,
    ctx,
  }: QuartzComponentProps) => {
    const titleSuffix = cfg.pageTitleSuffix ?? ""
    const title =
      (fileData.frontmatter?.title ?? i18n(cfg.locale).propertyDefaults.title) + titleSuffix
    const description =
      fileData.frontmatter?.socialDescription ??
      fileData.frontmatter?.description ??
      unescapeHTML(fileData.description?.trim() ?? i18n(cfg.locale).propertyDefaults.description)

    const { css, js, additionalHead } = externalResources

    const url = new URL(`https://${cfg.baseUrl ?? "example.com"}`)
    const path = url.pathname as FullSlug
    const baseDir = fileData.slug === "404" ? path : pathToRoot(fileData.slug!)
    const iconPath = joinSegments(baseDir, "static/icon.png")

    // Url of current page
    const rawSocialUrl =
      fileData.slug === "404" ? url.toString() : joinSegments(url.toString(), fileData.slug!)
    const socialUrl = encodeMetaUrl(rawSocialUrl)

    const usesCustomOgImage = ctx.cfg.plugins.emitters.some((e) => e.name === "CustomOgImages")
    const ogImageDefaultPath = encodeMetaUrl(`https://${cfg.baseUrl}/static/og-image.png`)
    const readerModePersistenceScript = `
      (() => {
        const storageKey = "reader-mode"

        const applyStoredReaderMode = () => {
          try {
            const enabled = window.localStorage.getItem(storageKey) === "true"
            document.documentElement.setAttribute("reader-mode", enabled ? "on" : "off")
          } catch {}
        }

        const bindReaderModeToggle = () => {
          const toggle = document.querySelector(".readermode")
          if (!(toggle instanceof HTMLElement) || toggle.dataset.persistenceBound === "true") {
            return
          }

          toggle.dataset.persistenceBound = "true"
          toggle.addEventListener("click", () => {
            window.setTimeout(() => {
              try {
                const enabled = document.documentElement.getAttribute("reader-mode") === "on"
                window.localStorage.setItem(storageKey, String(enabled))
              } catch {}
            }, 0)
          })
        }

        const syncReaderMode = () => {
          applyStoredReaderMode()
          bindReaderModeToggle()
        }

        document.addEventListener("nav", syncReaderMode)
        document.addEventListener("DOMContentLoaded", syncReaderMode)
        syncReaderMode()
      })()
    `

    const coreStylesheet = css[0]?.content
    const coreScript = js.find(
      (r) => r.loadTime === "beforeDOMReady" && r.contentType === "external",
    )

    return (
      <head>
        <title>{title}</title>
        <meta charSet="utf-8" />
        {coreStylesheet && <link rel="preload" href={coreStylesheet} as="style" />}
        {coreScript && coreScript.contentType === "external" && (
          <link rel="preload" href={coreScript.src} as="script" />
        )}
        {cfg.theme.cdnCaching && cfg.theme.fontOrigin === "googleFonts" && (
          <>
            <link rel="preconnect" href="https://fonts.googleapis.com" />
            <link rel="preconnect" href="https://fonts.gstatic.com" />
            <link rel="stylesheet" href={googleFontHref(cfg.theme)} />
            {cfg.theme.typography.title && (
              <link rel="stylesheet" href={googleFontSubsetHref(cfg.theme, cfg.pageTitle)} />
            )}
          </>
        )}
        <link rel="preconnect" href="https://cdnjs.cloudflare.com" crossOrigin="anonymous" />
        <meta name="viewport" content="width=device-width, initial-scale=1.0" />

        <meta name="og:site_name" content={cfg.pageTitle}></meta>
        <meta property="og:title" content={title} />
        <meta property="og:type" content="website" />
        <meta name="twitter:card" content="summary_large_image" />
        <meta name="twitter:title" content={title} />
        <meta name="twitter:description" content={description} />
        <meta property="og:description" content={description} />
        <meta property="og:image:alt" content={description} />

        {!usesCustomOgImage && (
          <>
            <meta property="og:image" content={ogImageDefaultPath} />
            <meta property="og:image:url" content={ogImageDefaultPath} />
            <meta name="twitter:image" content={ogImageDefaultPath} />
            <meta
              property="og:image:type"
              content={`image/${getFileExtension(ogImageDefaultPath) ?? "png"}`}
            />
          </>
        )}

        {cfg.baseUrl && (
          <>
            <meta property="twitter:domain" content={cfg.baseUrl}></meta>
            <meta property="og:url" content={socialUrl}></meta>
            <meta property="twitter:url" content={socialUrl}></meta>
          </>
        )}

        <link rel="icon" href={iconPath} />
        <meta name="description" content={description} />
        <meta name="generator" content="Quartz" />

        {css.map((resource) => CSSResourceToStyleElement(resource, true))}
        {js
          .filter((resource) => resource.loadTime === "beforeDOMReady")
          .map((res) => JSResourceToScriptElement(res, true))}
        {additionalHead.map((resource) => {
          const headNode = typeof resource === "function" ? resource(fileData) : resource
          return normalizeHeadMetaUrls(headNode)
        })}
        <script dangerouslySetInnerHTML={{ __html: readerModePersistenceScript }}></script>
      </head>
    )
  }

  return Head
}) satisfies QuartzComponentConstructor
