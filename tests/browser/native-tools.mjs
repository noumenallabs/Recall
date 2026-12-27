import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { join } from "node:path";
import { chown } from "node:fs/promises";
const exec = promisify(execFile);
let bin = process.env.PG_BINDIR;
// PostgreSQL refuses to run as root; in root containers run it as the postgres user.
const asRoot = typeof process.getuid === "function" && process.getuid() === 0;
export async function PG(name, args) {
  bin ??= (await exec("pg_config", ["--bindir"])).stdout.trim();
  if (asRoot)
    return exec("runuser", ["-u", "postgres", "--", join(bin, name), ...args], {
      maxBuffer: 2 * 1024 * 1024,
    });
  return exec(join(bin, name), args, { maxBuffer: 2 * 1024 * 1024 });
}
/** Give a fresh data directory to the server's OS user (no-op unless root). */
export async function ownDataDir(dir) {
  if (!asRoot) return;
  const { stdout } = await exec("id", ["-u", "postgres"]);
  const { stdout: g } = await exec("id", ["-g", "postgres"]);
  await chown(dir, Number(stdout), Number(g));
}
