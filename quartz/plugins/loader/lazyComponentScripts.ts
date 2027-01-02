import { createHash } from "crypto"
import { QuartzComponent, QuartzComponentConstructor } from "../../components/types"
import { StringResource } from "../../util/resources"

export const PIXI_DEV_CDN_URL = "https://cdn.jsdelivr.net/npm/pixi.js@8/dist/pixi.js"
export const PIXI_MIN_CDN_URL = "https://cdn.jsdelivr.net/npm/pixi.js@8/dist/pixi.min.js"

const lazyChunks = new Map<string, string>()
const decoratedInstances = new WeakSet<QuartzComponent>()

export function getLazyChunks(): ReadonlyMap<string, string> {
  return lazyChunks
}

export function clearLazyChunks(): void {
  lazyChunks.clear()
}

export function hashScriptContent(content: string): string {
  return createHash("sha256").update(content).digest("hex").slice(0, 8)
}

export function rewriteGraphPixiCdnUrl(script: string): string {
  return script.replaceAll(PIXI_DEV_CDN_URL, PIXI_MIN_CDN_URL)
}

export function registerLazyChunk(prefix: string, rawScript: string): string {
  const moduleSource = `export function init() {\n${rawScript}\n}\n`
  const hash = hashScriptContent(moduleSource)
  const chunkFile = `lazy-${prefix}-${hash}.js`
  lazyChunks.set(chunkFile, moduleSource)
  return chunkFile
}

export function resolveLazyChunkUrl(importerUrl: string, chunkFile: string): string {
  const isScriptSubdir = /\/static\/scripts\/[^/]+$/.test(new URL(importerUrl).pathname)
  return new URL((isScriptSubdir ? "./" : "./static/scripts/") + chunkFile, importerUrl).href
}

export function buildLazyGraphStub(chunkFile: string): string {
  const chunkLiteral = JSON.stringify(chunkFile)
  return `
const __chunkFile = ${chunkLiteral};
const __isScriptSubdir = /\\/static\\/scripts\\/[^/]+$/.test(new URL(import.meta.url).pathname);
const __chunkUrl = new URL((__isScriptSubdir ? "./" : "./static/scripts/") + __chunkFile, import.meta.url).href;

let __loaded = false;
let __loading = null;
let __tempOverlayCleanup = null;

function __clearTempOverlay() {
  if (__tempOverlayCleanup) {
    __tempOverlayCleanup();
    __tempOverlayCleanup = null;
  }
}

function __openGlobalGraphOptimistically() {
  const outer = document.querySelector(".global-graph-outer");
  if (!outer) return;
  outer.classList.add("active");
  __clearTempOverlay();
  const close = () => {
    outer.classList.remove("active");
    __clearTempOverlay();
  };
  const onClick = (e) => {
    if (e.target === outer) {
      e.preventDefault();
      e.stopPropagation();
      close();
    }
  };
  const onKeyDown = (e) => {
    if (e.key && e.key.startsWith("Esc")) {
      e.preventDefault();
      close();
    }
  };
  outer.addEventListener("click", onClick);
  document.addEventListener("keydown", onKeyDown);
  __tempOverlayCleanup = () => {
    outer.removeEventListener("click", onClick);
    document.removeEventListener("keydown", onKeyDown);
  };
}

function __activateGraph(openGlobal) {
  if (openGlobal) {
    __openGlobalGraphOptimistically();
  }
  if (__loaded) return Promise.resolve();
  if (__loading) return __loading;

  if (typeof fetchData !== "undefined" && typeof fetchData.then === "function") {
    Promise.resolve(fetchData).catch(() => {});
  }

  __loading = import(__chunkUrl)
    .then((mod) => {
      __loaded = true;
      __clearTempOverlay();
      const initFn = mod.init;
      initFn();
    })
    .catch((err) => {
      __loading = null;
      __clearTempOverlay();
      console.error("[quartz] failed to load lazy graph chunk:", err);
    });
  return __loading;
}

function __setupLazyGraph(e) {
  if (__loaded) return;

  const slug = e && e.detail && e.detail.url ? e.detail.url : document.body.dataset.slug;
  if (slug) {
    try {
      const visited = new Set(JSON.parse(localStorage.getItem("graph-visited") || "[]"));
      visited.add(slug);
      localStorage.setItem("graph-visited", JSON.stringify([...visited]));
    } catch {}
  }

  const containers = [...document.querySelectorAll(".graph-container")];
  if (containers.length > 0) {
    if (typeof IntersectionObserver === "function") {
      const observer = new IntersectionObserver(
        (entries) => {
          if (entries.some((entry) => entry.isIntersecting)) {
            observer.disconnect();
            __activateGraph(false);
          }
        },
        { rootMargin: "200px 0px" },
      );
      for (const el of containers) {
        observer.observe(el);
      }
      window.addCleanup(() => observer.disconnect());
    } else {
      __activateGraph(false);
    }
  }

  const globalIcons = [...document.querySelectorAll(".global-graph-icon")];
  for (const icon of globalIcons) {
    const onIconClick = (evt) => {
      if (__loaded) return;
      evt.preventDefault();
      __activateGraph(true);
    };
    icon.addEventListener("click", onIconClick);
    window.addCleanup(() => icon.removeEventListener("click", onIconClick));
  }

  const onShortcut = (evt) => {
    if (__loaded) return;
    if ((evt.ctrlKey || evt.metaKey) && !evt.shiftKey && evt.key && evt.key.toLowerCase() === "g") {
      evt.preventDefault();
      __activateGraph(true);
    }
  };
  document.addEventListener("keydown", onShortcut);
  window.addCleanup(() => {
    document.removeEventListener("keydown", onShortcut);
    __clearTempOverlay();
  });
}

document.addEventListener("nav", __setupLazyGraph);
`
}

export function buildLazySearchStub(chunkFile: string): string {
  const chunkLiteral = JSON.stringify(chunkFile)
  return `
const __chunkFile = ${chunkLiteral};
const __isScriptSubdir = /\\/static\\/scripts\\/[^/]+$/.test(new URL(import.meta.url).pathname);
const __chunkUrl = new URL((__isScriptSubdir ? "./" : "./static/scripts/") + __chunkFile, import.meta.url).href;

let __chunkLoaded = false;
let __initialized = false;
let __loading = null;
let __capturedNavHandlers = [];
let __currentSlug = document.body.dataset.slug || "";
let __tempCloseCleanup = null;

function __clearTempClose() {
  if (__tempCloseCleanup) {
    __tempCloseCleanup();
    __tempCloseCleanup = null;
  }
}

function __openSearchOptimistically(searchEl, prefillHash) {
  if (!searchEl) return { container: null, bar: null };
  const container = searchEl.querySelector(".search-container");
  const bar = searchEl.querySelector(".search-bar");
  const button = searchEl.querySelector(".search-button");
  const sidebar = container ? container.closest(".sidebar") : null;

  if (container) {
    container.classList.add("active");
  }
  if (sidebar) {
    sidebar.style.zIndex = "9999";
  }
  if (button) {
    button.setAttribute("aria-expanded", "true");
  }
  if (bar) {
    if (prefillHash && !bar.value) {
      bar.value = "#";
    }
    bar.focus();
  }

  __clearTempClose();
  if (container) {
    const close = () => {
      container.classList.remove("active");
      if (sidebar) sidebar.style.zIndex = "";
      if (button) button.setAttribute("aria-expanded", "false");
      __clearTempClose();
    };
    const onBackdropClick = (evt) => {
      if (evt.target === container) {
        evt.preventDefault();
        evt.stopPropagation();
        close();
      }
    };
    const onEscape = (evt) => {
      if (evt.key && evt.key.startsWith("Esc")) {
        evt.preventDefault();
        close();
      }
    };
    container.addEventListener("click", onBackdropClick);
    document.addEventListener("keydown", onEscape);
    __tempCloseCleanup = () => {
      container.removeEventListener("click", onBackdropClick);
      document.removeEventListener("keydown", onEscape);
    };
  }

  return { container, bar };
}

function __activateSearch(searchEl, prefillHash) {
  if (__initialized) return Promise.resolve();
  const { container, bar } = __openSearchOptimistically(searchEl, prefillHash);

  if (__loading) return __loading;

  if (typeof fetchData !== "undefined" && typeof fetchData.then === "function") {
    Promise.resolve(fetchData).catch(() => {});
  }

  __loading = (async () => {
    try {
      if (!__chunkLoaded) {
        const mod = await import(__chunkUrl);
        const origAdd = document.addEventListener.bind(document);
        const captured = [];
        document.addEventListener = function (type, listener, options) {
          if (type === "nav" && typeof listener === "function") {
            captured.push(listener);
          }
          return origAdd(type, listener, options);
        };
        try {
          const initFn = mod.init;
          initFn();
        } finally {
          document.addEventListener = origAdd;
        }
        __capturedNavHandlers = captured;
        __chunkLoaded = true;
      }

      const wasActive = Boolean(container && container.classList.contains("active"));
      const slug = document.body.dataset.slug || __currentSlug;
      const navEvent = new CustomEvent("nav", { detail: { url: slug } });
      for (const handler of __capturedNavHandlers) {
        await handler(navEvent);
      }

      __clearTempClose();
      __initialized = true;

      if (container && wasActive) {
        if (!container.classList.contains("active")) {
          container.classList.add("active");
        }
        if (bar) {
          bar.focus();
          if (bar.value.length > 0) {
            bar.dispatchEvent(new Event("input", { bubbles: true }));
          }
        }
      }
    } catch (err) {
      __loading = null;
      __clearTempClose();
      console.error("[quartz] failed to load lazy search chunk:", err);
    }
  })();

  return __loading;
}

function __setupLazySearch(e) {
  __currentSlug = (e && e.detail && e.detail.url) || document.body.dataset.slug || "";
  if (__initialized) return;

  try {
    if (sessionStorage.getItem("search-term")) {
      __activateSearch(null, false);
      return;
    }
  } catch {}

  const searchElements = [...document.querySelectorAll(".search")];
  for (const searchEl of searchElements) {
    const button = searchEl.querySelector(".search-button");
    const bar = searchEl.querySelector(".search-bar");

    if (button) {
      const onButtonClick = (evt) => {
        if (__initialized) return;
        evt.preventDefault();
        __activateSearch(searchEl, false);
      };
      button.addEventListener("click", onButtonClick);
      window.addCleanup(() => button.removeEventListener("click", onButtonClick));
    }

    if (bar) {
      const onBarFocus = () => {
        if (__initialized) return;
        __activateSearch(searchEl, false);
      };
      bar.addEventListener("focus", onBarFocus);
      window.addCleanup(() => bar.removeEventListener("focus", onBarFocus));
    }
  }

  const onKeyDown = (evt) => {
    if (__initialized) return;
    if ((evt.ctrlKey || evt.metaKey) && evt.key && evt.key.toLowerCase() === "k") {
      evt.preventDefault();
      const firstSearch = document.querySelector(".search");
      __activateSearch(firstSearch, Boolean(evt.shiftKey));
    }
  };
  document.addEventListener("keydown", onKeyDown);
  window.addCleanup(() => {
    document.removeEventListener("keydown", onKeyDown);
    __clearTempClose();
  });
}

document.addEventListener("nav", __setupLazySearch);
document.addEventListener("render", __setupLazySearch);
`
}

export function buildMobileDeferredExplorerScript(rawScript: string): string {
  return `
let __explorerBooted = false;
let __explorerSlug = document.body.dataset.slug || "";

function __runExplorerUpstream() {
${rawScript}
}

function __isDesktopOrVisibleExplorer() {
  if (typeof window.matchMedia !== "function") return true;
  if (window.matchMedia("(min-width: 801px)").matches) return true;
  const explorer = document.querySelector(".explorer");
  if (!explorer) return false;
  return !explorer.closest(".desktop-only");
}

function __bootExplorer(dispatchNav) {
  if (__explorerBooted) return;
  __explorerBooted = true;
  if (!dispatchNav) {
    __runExplorerUpstream();
    return;
  }
  const origAdd = document.addEventListener.bind(document);
  const captured = [];
  document.addEventListener = function (type, listener, options) {
    if (type === "nav" && typeof listener === "function") {
      captured.push(listener);
    }
    return origAdd(type, listener, options);
  };
  try {
    __runExplorerUpstream();
  } finally {
    document.addEventListener = origAdd;
  }
  const slug = document.body.dataset.slug || __explorerSlug;
  const navEvent = new CustomEvent("nav", { detail: { url: slug } });
  for (const handler of captured) {
    handler(navEvent);
  }
}

if (__isDesktopOrVisibleExplorer()) {
  __bootExplorer(false);
} else {
  const __mq = window.matchMedia("(min-width: 801px)");
  const __onMediaChange = (evt) => {
    if (evt.matches) {
      __mq.removeEventListener("change", __onMediaChange);
      __bootExplorer(true);
    }
  };
  __mq.addEventListener("change", __onMediaChange);
  document.addEventListener("nav", (e) => {
    __explorerSlug = (e && e.detail && e.detail.url) || document.body.dataset.slug || "";
    if (!__explorerBooted && __isDesktopOrVisibleExplorer()) {
      __mq.removeEventListener("change", __onMediaChange);
      __bootExplorer(true);
    }
  });
}
`
}

function joinStringResource(resource: StringResource | undefined): string | null {
  if (!resource) return null
  if (Array.isArray(resource)) {
    const joined = resource.filter(Boolean).join("\n")
    return joined.length > 0 ? joined : null
  }
  return resource.length > 0 ? resource : null
}

function isGraphComponent(pluginName: string, exportName: string): boolean {
  return (
    (pluginName === "@quartz-community/graph" || pluginName === "graph") && exportName === "Graph"
  )
}

function isSearchComponent(pluginName: string, exportName: string): boolean {
  return (
    (pluginName === "@quartz-community/search" || pluginName === "search") &&
    exportName === "Search"
  )
}

function isExplorerComponent(pluginName: string, exportName: string): boolean {
  return (
    (pluginName === "@quartz-community/explorer" || pluginName === "explorer") &&
    exportName === "Explorer"
  )
}

export function decorateExternalComponent(
  pluginName: string,
  exportName: string,
  component: QuartzComponentConstructor<any>,
): QuartzComponentConstructor<any> {
  const graph = isGraphComponent(pluginName, exportName)
  const search = isSearchComponent(pluginName, exportName)
  const explorer = isExplorerComponent(pluginName, exportName)

  if (!graph && !search && !explorer) {
    return component
  }

  const wrapped: QuartzComponentConstructor<any> = (opts?: any) => {
    const instance = component(opts)
    if (!instance || decoratedInstances.has(instance)) {
      return instance
    }

    const rawScript = joinStringResource(instance.afterDOMLoaded)
    if (rawScript) {
      if (graph) {
        const patched = rewriteGraphPixiCdnUrl(rawScript)
        const chunkFile = registerLazyChunk("graph", patched)
        instance.afterDOMLoaded = buildLazyGraphStub(chunkFile)
      } else if (search) {
        const chunkFile = registerLazyChunk("search", rawScript)
        instance.afterDOMLoaded = buildLazySearchStub(chunkFile)
      } else if (explorer) {
        instance.afterDOMLoaded = buildMobileDeferredExplorerScript(rawScript)
      }
      decoratedInstances.add(instance)
    }

    return instance
  }

  return wrapped
}
