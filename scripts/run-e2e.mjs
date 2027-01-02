import { spawnSync } from "node:child_process"
import { resolve } from "node:path"

const args = process.argv.slice(2)
const e2eBin = resolve("node_modules", "e2e", "dist", "cli", "bin.js")
const env = {
  ...process.env,
  E2E_TELEMETRY_DISABLED: process.env.E2E_TELEMETRY_DISABLED ?? "1",
}

if (args[0] === "explore" && env.E2E_ACP === undefined) {
  env.E2E_ACP = "1"
}

const result = spawnSync(process.execPath, [e2eBin, ...args], {
  stdio: "inherit",
  env,
})

if (result.error) {
  console.error(result.error)
  process.exit(1)
}

process.exit(result.status ?? 1)
