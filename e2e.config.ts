import { acp } from "@e2e-dev/acp"
import { web } from "@e2e-dev/web"
import type { E2EConfig } from "e2e"

// e2e@0.26.1 has no `telemetry` config key (unknown keys fail with INVALID_CONFIG);
// telemetry is opted out via E2E_TELEMETRY_DISABLED=1 (read live from process.env).
process.env.E2E_TELEMETRY_DISABLED ??= "1"

function isTruthyFlag(value: string | undefined): boolean {
  if (!value) return false
  const normalized = value.trim().toLowerCase()
  return normalized !== "" && normalized !== "0" && normalized !== "false"
}

const isCi = isTruthyFlag(process.env.CI)
const enableAcp = isTruthyFlag(process.env.E2E_ACP) && !isCi
const externalAppUrl = process.env.APP_URL?.trim()

const antigravityExecutor = enableAcp
  ? acp({
      // @e2e-dev/acp@0.1.5 exposes generic `acp()` alongside `claudeCode()`/`codex()`.
      // Antigravity CLI (`agy`) implements ACP over stdio via `agy acp --stdio`.
      command: process.env.E2E_ACP_COMMAND ?? "agy",
      args: ["acp", "--stdio"],
      name: "antigravity",
    })
  : undefined

const config = {
  projectId: "oldwinter-dg3",
  tests: "tests/e2e/**/*.e2e.ts",
  output: ".e2e",
  // Single worker shares one Chromium instance across isolated browser contexts:
  // avoids Windows 11 headless WebGL (Quartz Graph) contention and runs ~4x faster locally.
  workers: 1,
  // Playwright 1.65.1 + Chrome for Testing 159 on native Windows 11 can take up to ~40s
  // to exit during `browser.close()`, exceeding the 30s default cleanupTimeout.
  cleanupTimeout: 60_000,
  trace: "retain-on-failure",
  video: "off",
  targets: [
    {
      name: "web",
      engine: web({
        browser: "chromium",
        viewport: { width: 1440, height: 900 },
      }),
      app: {
        url: externalAppUrl || "http://127.0.0.1:0",
        identity: "oldwinter-dg3-web",
        ...(externalAppUrl
          ? {}
          : {
              command: {
                executable: process.execPath,
                args: ["scripts/serve-e2e.mjs", "--port", "{port}"],
                startupTimeout: 600_000,
                log: ".e2e/logs/app.log",
              },
            }),
      },
    },
  ],
  ...(antigravityExecutor
    ? {
        agents: {
          default: {
            executor: antigravityExecutor,
            context:
              "oldwinter's Quartz v5 digital garden (zh-CN + English notes, SPA navigation, local FlexSearch modal, dark/light theme toggle, 10 theme presets, reader mode, desktop Explorer sidebar, Table of Contents, and 19 interactive Obsidian Canvas pages).",
          },
        },
      }
    : {}),
} satisfies E2EConfig

export default config
