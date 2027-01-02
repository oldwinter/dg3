import path from "path"
import { FilePath } from "./path"
import { globby } from "globby"
import { minimatch } from "minimatch"

export function toPosixPath(fp: string): string {
  return fp.split(path.sep).join("/")
}

export function matchesIgnorePatterns(fp: string, ignorePatterns: string[]): boolean {
  const pathStr = toPosixPath(fp)
  if (pathStr === ".git" || pathStr.startsWith(".git/")) return true
  for (const rawPattern of ignorePatterns) {
    const pattern = rawPattern.replace(/\/+$/, "")
    if (!pattern) continue
    if (minimatch(pathStr, pattern, { dot: true })) {
      return true
    }
    if (minimatch(pathStr, `${pattern}/**`, { dot: true })) {
      return true
    }
    if (!pattern.includes("/") && minimatch(pathStr, `**/${pattern}/**`, { dot: true })) {
      return true
    }
  }
  return false
}

export async function glob(
  pattern: string,
  cwd: string,
  ignorePatterns: string[],
): Promise<FilePath[]> {
  const fps = (
    await globby(pattern, {
      cwd,
      ignore: ignorePatterns,
      gitignore: true,
    })
  ).map(toPosixPath)
  return fps as FilePath[]
}
