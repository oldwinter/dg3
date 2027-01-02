export function stripCalloutTitleContinuation(title: string): string {
  const trailingSpace = title.replace(/[ \t]+$/u, "")
  const slashMatch = trailingSpace.match(/(\\+)$/)
  if (!slashMatch) {
    return title
  }
  // An odd run of trailing backslashes means the final backslash is a Markdown
  // line-continuation escape; an even run represents literal escaped backslashes.
  if (slashMatch[1].length % 2 === 0) {
    return title
  }
  return trailingSpace.slice(0, -1).replace(/[ \t]+$/u, "")
}

const CALLOUT_OPEN = /^((?:>[ \t]*)+\[![\w-]+(?:\|[^\]]+)?\][+-]?)(.*)$/
const FENCE_OPEN = /^[ \t]{0,3}(`{3,}|~{3,})/

export function stripCalloutTitleContinuationsInMarkdown(src: string): string {
  const newline = src.includes("\r\n") ? "\r\n" : src.includes("\r") ? "\r" : "\n"
  let activeFenceChar: "`" | "~" | null = null
  let activeFenceLen = 0

  return src
    .split(/\r\n|\r|\n/)
    .map((line) => {
      if (activeFenceChar !== null) {
        const closeMatch = line.match(
          new RegExp(`^[ \\t]{0,3}${activeFenceChar}{${activeFenceLen},}[ \\t]*$`),
        )
        if (closeMatch) {
          activeFenceChar = null
          activeFenceLen = 0
        }
        return line
      }

      const fenceMatch = line.match(FENCE_OPEN)
      if (fenceMatch) {
        activeFenceChar = fenceMatch[1][0] as "`" | "~"
        activeFenceLen = fenceMatch[1].length
        return line
      }

      const match = line.match(CALLOUT_OPEN)
      if (!match) {
        return line
      }
      const [, directive, rest] = match
      return `${directive}${stripCalloutTitleContinuation(rest ?? "")}`
    })
    .join(newline)
}
