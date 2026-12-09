// Packs the installable plugin: ../dist/remitland-banknotes-<version>.zip containing remitland-banknotes/
// (PHP + assets + readme), without app/ (source) and node_modules. Uses Windows' own tar.exe (standard zip with / paths), `zip` elsewhere.
import { cpSync, mkdirSync, readFileSync, rmSync } from "node:fs"
import { execFileSync } from "node:child_process"
import { dirname, join, resolve } from "node:path"
import { fileURLToPath } from "node:url"

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../..")
const version = /Version:\s*([0-9.]+)/.exec(readFileSync(join(root, "remitland-banknotes.php"), "utf8"))?.[1] ?? "dev"
const out = join(root, "dist")
const stage = join(out, "stage")
const pkg = join(stage, "remitland-banknotes")
const zip = join(out, `remitland-banknotes-${version}.zip`)

rmSync(stage, { recursive: true, force: true })
rmSync(zip, { force: true })
mkdirSync(pkg, { recursive: true })
for (const p of ["remitland-banknotes.php", "readme.txt", "includes", "assets"]) cpSync(join(root, p), join(pkg, p), { recursive: true })

if (process.platform === "win32") {
  execFileSync(join(process.env.SystemRoot ?? "C:\\Windows", "System32", "tar.exe"), ["-a", "-c", "-f", zip, "remitland-banknotes"], { cwd: stage, stdio: "inherit" })
} else {
  execFileSync("zip", ["-rq", zip, "remitland-banknotes"], { cwd: stage, stdio: "inherit" })
}
rmSync(stage, { recursive: true, force: true })
console.log("Plugin zip:", zip)
