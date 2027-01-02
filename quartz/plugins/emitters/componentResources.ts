import { createHash } from "crypto"
import { FullSlug, joinSegments } from "../../util/path"
import { QuartzEmitterPlugin } from "../types"

// @ts-ignore
import spaRouterScript from "../../components/scripts/spa.inline"
// @ts-ignore
import popoverScript from "../../components/scripts/popover.inline"
import headingPermalinksScript from "../../components/scripts/headingPermalinks.inline"
import quoteLinkScript from "../../components/scripts/quoteLink.inline"
import { backToTopScript } from "../../components/scripts/backToTop"
import baseStyles from "../../styles/base.scss"
import customStyles from "../../styles/custom.scss"
import popoverStyle from "../../components/styles/popover.scss"
import { readingProgressScript } from "../../components/scripts/readingProgress"
import { readLaterScript } from "../../components/scripts/readLater"
import readLaterStyle from "../../components/styles/readLater.scss"
import { resumeReadingScript } from "../../components/scripts/resumeReading"
import resumeReadingStyle from "../../components/styles/resumeReading.scss"
import quoteLinkStyle from "../../components/styles/quoteLink.scss"
import { mobileOutlineScript } from "../../components/scripts/mobileOutline"
import mobileOutlineStyle from "../../components/styles/mobileOutline.scss"
import { randomWanderScript } from "../../components/scripts/randomWander"
import randomWanderStyle from "../../components/styles/randomWander.scss"
import { noteShareScript } from "../../components/scripts/noteShare"
import noteShareStyle from "../../components/styles/noteShare.scss"
import { localLinkWanderScript } from "../../components/scripts/localLinkWander"
import localLinkWanderStyle from "../../components/styles/localLinkWander.scss"
import { wideContentScrollScript } from "../../components/scripts/wideContentScroll"
import { searchEmptyStateScript } from "../../components/scripts/searchEmptyState"
import searchFeedbackStyle from "../../components/styles/searchFeedback.scss"
import wideContentScrollStyle from "../../components/styles/wideContentScroll.scss"
import { tableMarkdownScript } from "../../components/scripts/tableMarkdown"
import tableMarkdownStyle from "../../components/styles/tableMarkdown.scss"
import { codeFoldingScript } from "../../components/scripts/codeFolding"
import codeFoldingStyle from "../../components/styles/codeFolding.scss"
import {
  readingComfortBootstrapScript,
  readingComfortScript,
} from "../../components/scripts/readingComfort"
import readingComfortStyle from "../../components/styles/readingComfort.scss"
import { readingTrailScript } from "../../components/scripts/readingTrail"
import readingTrailStyle from "../../components/styles/readingTrail.scss"
import { BuildCtx } from "../../util/ctx"
import { QuartzComponent } from "../../components/types"
import { normalizeResource } from "../../util/resources"
import { componentRegistry } from "../../components/registry"
import {
  googleFontHref,
  googleFontSubsetHref,
  joinStyles,
  processGoogleFonts,
} from "../../util/theme"
import { Features, transform } from "lightningcss"
import { transform as transpile } from "esbuild"
import { write } from "./helpers"

function hashContent(content: string | Buffer): string {
  return createHash("sha256").update(content).digest("hex").slice(0, 8)
}

type ComponentResources = {
  css: string[]
  beforeDOMLoaded: string[]
  afterDOMLoaded: string[]
  componentCssStrings: Set<string>
}

function getComponentResources(ctx: BuildCtx): ComponentResources {
  const allComponents: Set<QuartzComponent> = new Set()

  for (const emitter of ctx.cfg.plugins.emitters) {
    const components = emitter.getQuartzComponents?.(ctx) ?? []
    for (const component of components) {
      allComponents.add(component)
    }
  }

  for (const component of componentRegistry.getAllComponents()) {
    allComponents.add(component)
  }

  const componentResources = {
    css: new Set<string>(),
    beforeDOMLoaded: new Set<string>(),
    afterDOMLoaded: new Set<string>(),
  }

  for (const component of allComponents) {
    const { css, beforeDOMLoaded, afterDOMLoaded } = component
    for (const c of normalizeResource(css)) componentResources.css.add(c)
    for (const b of normalizeResource(beforeDOMLoaded)) componentResources.beforeDOMLoaded.add(b)
    for (const a of normalizeResource(afterDOMLoaded)) componentResources.afterDOMLoaded.add(a)
  }

  return {
    css: [...componentResources.css],
    beforeDOMLoaded: [...componentResources.beforeDOMLoaded],
    afterDOMLoaded: [...componentResources.afterDOMLoaded],
    componentCssStrings: new Set(componentResources.css),
  }
}

async function joinScripts(scripts: string[]): Promise<string> {
  // wrap with iife to prevent scope collision
  const script = scripts.map((script) => `(function () {${script}})();`).join("\n")

  // minify with esbuild
  const res = await transpile(script, {
    minify: true,
  })

  return res.code
}

const asyncStylesheetActivatorScript = `
for (const link of document.querySelectorAll('link[data-async-stylesheet="true"]')) {
  if (!(link instanceof HTMLLinkElement)) continue
  const activate = () => {
    link.media = "all"
  }
  if (link.sheet) {
    activate()
  } else {
    link.addEventListener("load", activate, { once: true })
  }
}
`

const readerModePersistenceScript = `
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
`

function stripLeadingCharset(css: string): string {
  return css.replace(/^\uFEFF?\s*@charset\s+["'][^"']+["']\s*;/i, "")
}

function addGlobalPageResources(ctx: BuildCtx, componentResources: ComponentResources) {
  const cfg = ctx.cfg.configuration

  componentResources.beforeDOMLoaded.push(asyncStylesheetActivatorScript)
  componentResources.beforeDOMLoaded.push(readerModePersistenceScript)

  componentResources.afterDOMLoaded.push(headingPermalinksScript)
  componentResources.afterDOMLoaded.push(quoteLinkScript)
  componentResources.afterDOMLoaded.push(backToTopScript)
  componentResources.afterDOMLoaded.push(readingProgressScript)
  componentResources.afterDOMLoaded.push(readLaterScript)
  componentResources.css.push(readLaterStyle)
  componentResources.afterDOMLoaded.push(resumeReadingScript)
  componentResources.css.push(resumeReadingStyle)
  componentResources.css.push(quoteLinkStyle)
  componentResources.afterDOMLoaded.push(mobileOutlineScript)
  componentResources.css.push(mobileOutlineStyle)
  componentResources.afterDOMLoaded.push(randomWanderScript)
  componentResources.css.push(randomWanderStyle)
  componentResources.afterDOMLoaded.push(noteShareScript)
  componentResources.css.push(noteShareStyle)
  componentResources.afterDOMLoaded.push(localLinkWanderScript)
  componentResources.css.push(localLinkWanderStyle)
  componentResources.afterDOMLoaded.push(wideContentScrollScript)
  componentResources.afterDOMLoaded.push(searchEmptyStateScript)
  componentResources.css.push(searchFeedbackStyle)
  componentResources.css.push(wideContentScrollStyle)
  componentResources.afterDOMLoaded.push(tableMarkdownScript)
  componentResources.css.push(tableMarkdownStyle)
  componentResources.afterDOMLoaded.push(codeFoldingScript)
  componentResources.css.push(codeFoldingStyle)
  componentResources.beforeDOMLoaded.push(readingComfortBootstrapScript)
  componentResources.afterDOMLoaded.push(readingComfortScript)
  componentResources.css.push(readingComfortStyle)
  componentResources.afterDOMLoaded.push(readingTrailScript)
  componentResources.css.push(readingTrailStyle)

  // popovers
  if (cfg.enablePopovers) {
    componentResources.afterDOMLoaded.push(popoverScript)
    componentResources.css.push(popoverStyle)
  }

  if (cfg.analytics?.provider === "google") {
    const tagId = cfg.analytics.tagId
    componentResources.afterDOMLoaded.push(`
      const gtagScript = document.createElement('script');
      gtagScript.src = 'https://www.googletagmanager.com/gtag/js?id=${tagId}';
      gtagScript.defer = true;
      gtagScript.onload = () => {
        window.dataLayer = window.dataLayer || [];
        function gtag() {
          dataLayer.push(arguments);
        }
        gtag('js', new Date());
        gtag('config', '${tagId}', { send_page_view: false });
        gtag('event', 'page_view', { page_title: document.title, page_location: location.href });
        document.addEventListener('nav', () => {
          gtag('event', 'page_view', { page_title: document.title, page_location: location.href });
        });
      };
      
      document.head.appendChild(gtagScript);
    `)
  } else if (cfg.analytics?.provider === "plausible") {
    const plausibleHost = cfg.analytics.host ?? "https://plausible.io"
    componentResources.afterDOMLoaded.push(`
      const plausibleScript = document.createElement('script');
      plausibleScript.src = '${plausibleHost}/js/script.manual.js';
      plausibleScript.setAttribute('data-domain', location.hostname);
      plausibleScript.defer = true;
      plausibleScript.onload = () => {
        window.plausible = window.plausible || function () { (window.plausible.q = window.plausible.q || []).push(arguments); };
        plausible('pageview');
        document.addEventListener('nav', () => {
          plausible('pageview');
        });
      };

      document.head.appendChild(plausibleScript);
    `)
  } else if (cfg.analytics?.provider === "umami") {
    componentResources.afterDOMLoaded.push(`
      const umamiScript = document.createElement("script");
      umamiScript.src = "${cfg.analytics.host ?? "https://analytics.umami.is"}/script.js";
      umamiScript.setAttribute("data-website-id", "${cfg.analytics.websiteId}");
      umamiScript.setAttribute("data-auto-track", "true");
      umamiScript.defer = true;

      document.head.appendChild(umamiScript);
    `)
  } else if (cfg.analytics?.provider === "goatcounter") {
    componentResources.afterDOMLoaded.push(`
      const goatcounterScriptPre = document.createElement('script');
      goatcounterScriptPre.textContent = \`
        window.goatcounter = { no_onload: true };
      \`;
      document.head.appendChild(goatcounterScriptPre);

      const endpoint = "https://${cfg.analytics.websiteId}.${cfg.analytics.host ?? "goatcounter.com"}/count";
      const goatcounterScript = document.createElement('script');
      goatcounterScript.src = "${cfg.analytics.scriptSrc ?? "https://gc.zgo.at/count.js"}";
      goatcounterScript.defer = true;
      goatcounterScript.setAttribute('data-goatcounter', endpoint);
      goatcounterScript.onload = () => {
        window.goatcounter.endpoint = endpoint;
        goatcounter.count({ path: location.pathname });
        document.addEventListener('nav', () => {
          goatcounter.count({ path: location.pathname });
        });
      };

      document.head.appendChild(goatcounterScript);
    `)
  } else if (cfg.analytics?.provider === "posthog") {
    componentResources.afterDOMLoaded.push(`
      const posthogScript = document.createElement("script");
      posthogScript.innerHTML= \`!function(t,e){var o,n,p,r;e.__SV||(window.posthog=e,e._i=[],e.init=function(i,s,a){function g(t,e){var o=e.split(".");2==o.length&&(t=t[o[0]],e=o[1]),t[e]=function(){t.push([e].concat(Array.prototype.slice.call(arguments,0)))}}(p=t.createElement("script")).type="text/javascript",p.async=!0,p.src=s.api_host+"/static/array.js",(r=t.getElementsByTagName("script")[0]).parentNode.insertBefore(p,r);var u=e;for(void 0!==a?u=e[a]=[]:a="posthog",u.people=u.people||[],u.toString=function(t){var e="posthog";return"posthog"!==a&&(e+="."+a),t||(e+=" (stub)"),e},u.people.toString=function(){return u.toString(1)+".people (stub)"},o="capture identify alias people.set people.set_once set_config register register_once unregister opt_out_capturing has_opted_out_capturing opt_in_capturing reset isFeatureEnabled onFeatureFlags getFeatureFlag getFeatureFlagPayload reloadFeatureFlags group updateEarlyAccessFeatureEnrollment getEarlyAccessFeatures getActiveMatchingSurveys getSurveys onSessionId".split(" "),n=0;n<o.length;n++)g(u,o[n]);e._i.push([i,s,a])},e.__SV=1)}(document,window.posthog||[]);
      posthog.init('${cfg.analytics.apiKey}', {
        api_host: '${cfg.analytics.host ?? "https://app.posthog.com"}',
        capture_pageview: false,
      });
      document.addEventListener('nav', () => {
        posthog.capture('$pageview', { path: location.pathname });
      })\`

      document.head.appendChild(posthogScript);
    `)
  } else if (cfg.analytics?.provider === "tinylytics") {
    const siteId = cfg.analytics.siteId
    componentResources.afterDOMLoaded.push(`
      const tinylyticsScript = document.createElement('script');
      tinylyticsScript.src = 'https://tinylytics.app/embed/${siteId}.js?spa';
      tinylyticsScript.defer = true;
      tinylyticsScript.onload = () => {
        window.tinylytics.triggerUpdate();
        document.addEventListener('nav', () => {
          window.tinylytics.triggerUpdate();
        });
      };
      
      document.head.appendChild(tinylyticsScript);
    `)
  } else if (cfg.analytics?.provider === "cabin") {
    componentResources.afterDOMLoaded.push(`
      const cabinScript = document.createElement("script")
      cabinScript.src = "${cfg.analytics.host ?? "https://scripts.withcabin.com"}/hello.js"
      cabinScript.defer = true
      document.head.appendChild(cabinScript)
    `)
  } else if (cfg.analytics?.provider === "clarity") {
    componentResources.afterDOMLoaded.push(`
      const clarityScript = document.createElement("script")
      clarityScript.innerHTML= \`(function(c,l,a,r,i,t,y){c[a]=c[a]||function(){(c[a].q=c[a].q||[]).push(arguments)};
      t=l.createElement(r);t.defer=1;t.src="https://www.clarity.ms/tag/"+i;
      y=l.getElementsByTagName(r)[0];y.parentNode.insertBefore(t,y);
      })(window, document, "clarity", "script", "${cfg.analytics.projectId}");\`
      document.head.appendChild(clarityScript)
    `)
  } else if (cfg.analytics?.provider === "matomo") {
    componentResources.afterDOMLoaded.push(`
      const matomoScript = document.createElement("script");
      matomoScript.innerHTML = \`
      let _paq = window._paq = window._paq || [];

      // Track SPA navigation
      // https://developer.matomo.org/guides/spa-tracking
      document.addEventListener("nav", () => {
        _paq.push(['setCustomUrl', location.pathname]);
        _paq.push(['setDocumentTitle', document.title]);
        _paq.push(['trackPageView']);
      });

      _paq.push(['trackPageView']);
      _paq.push(['enableLinkTracking']);
      (function() {
        const u="//${cfg.analytics.host}/";
        _paq.push(['setTrackerUrl', u+'matomo.php']);
        _paq.push(['setSiteId', ${cfg.analytics.siteId}]);
        const d=document, g=d.createElement('script'), s=d.getElementsByTagName
('script')[0];
        g.type='text/javascript'; g.async=true; g.src=u+'matomo.js'; s.parentNode.insertBefore(g,s);
      })();
      \`
      document.head.appendChild(matomoScript);
    `)
  } else if (cfg.analytics?.provider === "vercel") {
    /**
     * script from {@link https://vercel.com/docs/analytics/quickstart?framework=html#add-the-script-tag-to-your-site|Vercel Docs}
     */
    componentResources.beforeDOMLoaded.push(`
      window.va = window.va || function () { (window.vaq = window.vaq || []).push(arguments); };
    `)
    componentResources.afterDOMLoaded.push(`
      const vercelInsightsScript = document.createElement("script")
      vercelInsightsScript.src = "/_vercel/insights/script.js"
      vercelInsightsScript.defer = true
      document.head.appendChild(vercelInsightsScript)
    `)
  } else if (cfg.analytics?.provider === "rybbit") {
    componentResources.afterDOMLoaded.push(`
      const rybbitScript = document.createElement("script");
      rybbitScript.src = "${cfg.analytics.host ?? "https://app.rybbit.io"}/api/script.js";
      rybbitScript.setAttribute("data-site-id", "${cfg.analytics.siteId}");
      rybbitScript.async = true;
      rybbitScript.defer = true;

      document.head.appendChild(rybbitScript);
    `)
  }

  if (cfg.enableSPA) {
    componentResources.afterDOMLoaded.push(spaRouterScript)
  } else {
    componentResources.afterDOMLoaded.push(`
      window.spaNavigate = (url, _) => window.location.assign(url)
      window.addCleanup = () => {}
      const event = new CustomEvent("nav", { detail: { url: document.body.dataset.slug } })
      document.dispatchEvent(event)
    `)
  }
}

// This emitter should not update the `resources` parameter. If it does, partial
// rebuilds may not work as expected.
export const ComponentResources: QuartzEmitterPlugin = () => {
  return {
    name: "ComponentResources",
    async *emit(ctx, _content, resources) {
      const cfg = ctx.cfg.configuration
      // component specific scripts and styles
      const componentResources = getComponentResources(ctx)
      let googleFontsStyleSheet = ""
      if (cfg.theme.fontOrigin === "local") {
        // let the user do it themselves in css
      } else if (cfg.theme.fontOrigin === "googleFonts" && !cfg.theme.cdnCaching) {
        // when cdnCaching is true, we link to google fonts in Head.tsx
        const theme = ctx.cfg.configuration.theme
        const response = await fetch(googleFontHref(theme))
        googleFontsStyleSheet = await response.text()

        if (theme.typography.title) {
          const title = ctx.cfg.configuration.pageTitle
          const response = await fetch(googleFontSubsetHref(theme, title))
          googleFontsStyleSheet += `\n${await response.text()}`
        }

        if (!cfg.baseUrl) {
          throw new Error(
            "baseUrl must be defined when using Google Fonts without cfg.theme.cdnCaching",
          )
        }

        const { processedStylesheet, fontFiles } = await processGoogleFonts(
          googleFontsStyleSheet,
          cfg.baseUrl,
        )
        googleFontsStyleSheet = processedStylesheet

        // Download and save font files
        for (const fontFile of fontFiles) {
          const res = await fetch(fontFile.url)
          if (!res.ok) {
            throw new Error(`Failed to fetch font ${fontFile.filename}`)
          }

          const buf = await res.arrayBuffer()
          yield write({
            ctx,
            slug: joinSegments("static", "fonts", fontFile.filename) as FullSlug,
            ext: `.${fontFile.extension}`,
            content: Buffer.from(buf),
          })
        }
      }

      // important that this goes *after* component scripts
      // as the "nav" event gets triggered here and we should make sure
      // that everyone else had the chance to register a listener for it
      addGlobalPageResources(ctx, componentResources)

      const useHashing = !ctx.argv.serve

      // Separate global CSS (added by addGlobalPageResources, e.g. popover CSS)
      // from component CSS. Global CSS was pushed onto componentResources.css
      // AFTER getComponentResources() returned, so it's not in componentCssStrings.
      const globalCss = componentResources.css.filter(
        (c) => !componentResources.componentCssStrings.has(c),
      )

      const componentCssChunks = [...componentResources.componentCssStrings].map(
        stripLeadingCharset,
      )

      const extractedInlineResources = new Map<string, string>()
      const inlinePluginCssChunks: string[] = []
      for (const cssResource of resources.css) {
        if (!(cssResource.inline ?? false)) continue
        inlinePluginCssChunks.push(stripLeadingCharset(cssResource.content))
        // Empty string signals renderPage() that this inline stylesheet was merged into index.css.
        extractedInlineResources.set(cssResource.content, "")
      }

      // Core CSS: theme + fonts + component CSS + inline plugin CSS + global CSS + base styles.
      // Bundling component & inline plugin CSS into the single preloaded index-<hash>.css
      // eliminates 25+ render-blocking HTTP requests per page and improves Brotli compression.
      const quartzBase = joinStyles(
        ctx.cfg.configuration.theme,
        stripLeadingCharset(googleFontsStyleSheet),
        ...componentCssChunks,
        ...inlinePluginCssChunks,
        ...globalCss.map(stripLeadingCharset),
        stripLeadingCharset(baseStyles),
      )
      const stylesheet = `@layer quartz-base {\n${quartzBase}\n}\n${stripLeadingCharset(customStyles)}`

      const prescript = await joinScripts(componentResources.beforeDOMLoaded)
      // Bundle and minify all afterDOMLoaded scripts into a single cached file (with SPA router
      // last so all nav listeners register before initial nav dispatch). Eliminates the 30-file
      // 3-hop dynamic-import waterfall in production builds while staying content-hashed.
      const postscript = await joinScripts(componentResources.afterDOMLoaded)

      const lightningTargets = {
        safari: (15 << 16) | (6 << 8), // 15.6
        ios_saf: (15 << 16) | (6 << 8), // 15.6
        edge: 115 << 16,
        firefox: 102 << 16,
        chrome: 109 << 16,
      }

      const cssContent = transform({
        filename: "index.css",
        code: Buffer.from(stylesheet),
        minify: true,
        targets: lightningTargets,
        include: Features.MediaQueries,
      }).code.toString()

      ctx.componentCssMap = new Map()

      for (const jsResource of resources.js) {
        if (jsResource.contentType !== "inline") continue

        const minified = await joinScripts([jsResource.script])
        const hash = hashContent(minified)
        const loadTimePrefix = jsResource.loadTime === "beforeDOMReady" ? "before" : "after"
        const slug = `static/resource-${loadTimePrefix}-${hash}`
        const filename = `${slug}.js`
        extractedInlineResources.set(jsResource.script, filename)

        yield write({
          ctx,
          slug: slug as FullSlug,
          ext: ".js",
          content: minified,
        })
      }

      ctx.extractedInlineResources = extractedInlineResources

      const cssHash = useHashing ? hashContent(cssContent) : null
      const prescriptHash = useHashing ? hashContent(prescript) : null
      const postscriptHash = useHashing ? hashContent(postscript) : null

      const cssSlug = cssHash ? `index-${cssHash}` : "index"
      const prescriptSlug = prescriptHash ? `prescript-${prescriptHash}` : "prescript"
      const postscriptSlug = postscriptHash ? `postscript-${postscriptHash}` : "postscript"

      ctx.hashedResourceNames = {
        "index.css": `${cssSlug}.css`,
        "prescript.js": `${prescriptSlug}.js`,
        "postscript.js": `${postscriptSlug}.js`,
      }

      yield write({
        ctx,
        slug: cssSlug as FullSlug,
        ext: ".css",
        content: cssContent,
      })

      yield write({
        ctx,
        slug: prescriptSlug as FullSlug,
        ext: ".js",
        content: prescript,
      })

      yield write({
        ctx,
        slug: postscriptSlug as FullSlug,
        ext: ".js",
        content: postscript,
      })
    },
    async *partialEmit() {},
  }
}
