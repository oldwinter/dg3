export type WideContentScrollState = {
  readonly overflowing: boolean
  readonly before: boolean
  readonly after: boolean
}

export function wideContentScrollState(
  scrollLeft: number,
  clientWidth: number,
  scrollWidth: number,
  direction: "ltr" | "rtl" = "ltr",
): WideContentScrollState {
  const maximum = Math.max(0, scrollWidth - clientWidth)
  const travelled = Math.min(
    maximum,
    Math.max(0, direction === "rtl" ? Math.abs(scrollLeft) : scrollLeft),
  )
  const overflowing = maximum > 1

  return {
    overflowing,
    before: overflowing && travelled > 1,
    after: overflowing && travelled < maximum - 1,
  }
}

export type WideContentLabels = {
  readonly table: string
  readonly code: string
}

export function wideContentLabels(dataset: DOMStringMap): WideContentLabels | undefined {
  const { wideContentTable: table, wideContentCode: code } = dataset
  if (!table || !code) return undefined
  return { table, code }
}

export const wideContentScrollScript = `
const wideContentScrollState = ${wideContentScrollState.toString()}
const wideContentLabels = ${wideContentLabels.toString()}

let cleanupCurrentWideContentScroll = () => {}
const cleanupWideContentScroll = () => {
  const cleanup = cleanupCurrentWideContentScroll
  cleanupCurrentWideContentScroll = () => {}
  cleanup()
}

function initializeWideContentScroll() {
  cleanupWideContentScroll()
  const labels = wideContentLabels(document.body.dataset)
  if (labels === undefined) return

  const targets = Array.from(
    document.querySelectorAll(".table-container, article pre > code:not(.mermaid)"),
  ).filter((target) => target instanceof HTMLElement)
  if (targets.length === 0) return

  const cleanups = []
  const items = []
  const resizeObserver =
    typeof ResizeObserver === "undefined" ? undefined : new ResizeObserver(() => updateAll())

  const measureItem = (item) => {
    const direction = getComputedStyle(item.target).direction === "rtl" ? "rtl" : "ltr"
    return wideContentScrollState(
      item.target.scrollLeft,
      item.target.clientWidth,
      item.target.scrollWidth,
      direction,
    )
  }

  const applyItem = (item, state) => {
    item.target.classList.toggle("wide-content-scroll", state.overflowing || item.hadClass)
    item.target.toggleAttribute("data-scroll-before", state.before)
    item.target.toggleAttribute("data-scroll-after", state.after)
    if (state.overflowing) {
      if (item.originalTabIndex === null) item.target.tabIndex = 0
      if (item.originalLabel === null) item.target.setAttribute("aria-label", item.label)
    } else {
      item.restoreAccessibility()
    }
  }

  const updateAll = () => {
    const states = items.map(measureItem)
    for (let i = 0; i < items.length; i++) {
      applyItem(items[i], states[i])
    }
  }

  for (const target of targets) {
    const originalTabIndex = target.getAttribute("tabindex")
    const originalLabel = target.getAttribute("aria-label")
    const hadClass = target.classList.contains("wide-content-scroll")
    const label = target.matches(".table-container")
      ? labels.table
      : labels.code

    const restoreAccessibility = () => {
      if (originalTabIndex === null) target.removeAttribute("tabindex")
      else target.setAttribute("tabindex", originalTabIndex)
      if (originalLabel === null) target.removeAttribute("aria-label")
      else target.setAttribute("aria-label", originalLabel)
    }
    const item = {
      target,
      originalTabIndex,
      originalLabel,
      hadClass,
      label,
      restoreAccessibility,
    }
    const updateSingle = () => applyItem(item, measureItem(item))

    items.push(item)
    target.addEventListener("scroll", updateSingle, { passive: true })
    resizeObserver?.observe(target)
    if (target.firstElementChild) resizeObserver?.observe(target.firstElementChild)

    cleanups.push(() => {
      target.removeEventListener("scroll", updateSingle)
      target.removeAttribute("data-scroll-before")
      target.removeAttribute("data-scroll-after")
      if (!hadClass) target.classList.remove("wide-content-scroll")
      restoreAccessibility()
    })
  }

  updateAll()

  window.addEventListener("resize", updateAll)
  cleanupCurrentWideContentScroll = () => {
    resizeObserver?.disconnect()
    window.removeEventListener("resize", updateAll)
    for (const cleanup of cleanups) cleanup()
  }
  window.addCleanup(cleanupWideContentScroll)
}

document.addEventListener("nav", initializeWideContentScroll)
document.addEventListener("render", initializeWideContentScroll)
`
