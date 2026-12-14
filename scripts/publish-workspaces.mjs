import { spawnSync } from "node:child_process";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ORDER = [
  "@humanmax/contracts",
  "@humanmax/findings",
  "@humanmax/core",
  "@humanmax/runtime-harness",
  "@humanmax/project-generator",
  "@humanmax/cli",
  "create-humanmax-agent",
  "humanmax",
];

const REGISTRY = "https://registry.npmjs.org";
const DEFAULT_VERIFICATION_ATTEMPTS = 121;
const DEFAULT_VERIFICATION_DELAY_MS = 5_000;
const MAX_FAILURE_DIAGNOSTIC_CHARS = 4_096;
function npm(args) {
  return spawnSync("npm", args, { encoding: "utf8", timeout: 120_000, maxBuffer: 8 * 1024 * 1024 });
}
function sleep(milliseconds) {
  return new Promise(resolve => setTimeout(resolve, milliseconds));
}
function npmFailureDiagnostic(result) {
  const raw = [result.error?.message, result.stderr, result.stdout]
    .filter(value => typeof value === "string" && value.trim())
    .join("\n");
  if (!raw) return "";
  const redacted = raw
    .replace(/\bnpm_[0-9A-Za-z]{20,}\b/g, "[REDACTED]")
    .replace(/((?:NPM|NODE_AUTH)_TOKEN\s*=\s*)\S+/gi, "$1[REDACTED]")
    .replace(/(_authToken\s*=\s*)\S+/gi, "$1[REDACTED]")
    .replace(/(Authorization\s*:\s*(?:Bearer|Basic)\s+)\S+/gi, "$1[REDACTED]");
  const bounded = redacted.length > MAX_FAILURE_DIAGNOSTIC_CHARS
    ? `…${redacted.slice(-MAX_FAILURE_DIAGNOSTIC_CHARS)}`
    : redacted;
  return `; npm output:\n${bounded.trim()}`;
}

// Read the immutable version resource, rather than a cached package version list.
export async function registryVersionExists(name, version, { fetch: request = globalThis.fetch } = {}) {
  try {
    const response = await request(`${REGISTRY}/${encodeURIComponent(name)}/${encodeURIComponent(version)}`, {
      headers: { Accept: "application/json", "Cache-Control": "no-cache" },
      cache: "no-store",
      signal: AbortSignal.timeout(15_000),
    });
    if (response.status === 404) {
      await response.body?.cancel();
      return false;
    }
    if (response.status !== 200) {
      await response.body?.cancel();
      throw new Error(`HTTP ${response.status}`);
    }
    const data = await response.json();
    if (data.name !== name || data.version !== version) throw new Error("invalid version identity");
    return true;
  } catch (error) {
    // Do not include response bodies, credentials, or arbitrary network diagnostics.
    const reason = /^HTTP \d{3}$/.test(error?.message) ? ` (${error.message})` : "";
    throw new Error(`registry lookup failed for ${name}@${version}${reason}; publication stopped`);
  }
}

export async function publishWorkspaces({
  run = npm,
  lookup = registryVersionExists,
  log = console.log,
  names = ORDER,
  dryRun = false,
  verificationAttempts = DEFAULT_VERIFICATION_ATTEMPTS,
  verificationDelayMs = DEFAULT_VERIFICATION_DELAY_MS,
  wait = sleep,
} = {}) {
  if (!Number.isInteger(verificationAttempts) || verificationAttempts < 1) {
    throw new Error("verificationAttempts must be a positive integer");
  }
  function workspaceVersion(name) {
    const result = run(["pkg", "get", "version", "--json", "-w", name]);
    let parsed;
    try { parsed = JSON.parse(result.stdout); } catch { /* fail below */ }
    // npm 11 returns a version string per workspace. npm 12 returns an object.
    const workspace = typeof parsed === "string" ? parsed : parsed?.[name];
    const version = typeof workspace === "string" ? workspace : workspace?.version;
    if (result.status !== 0 || typeof version !== "string" || !/^\d+\.\d+\.\d+(?:[-+][0-9A-Za-z.+-]+)?$/.test(version)) {
      throw new Error(`could not read version for ${name}`);
    }
    return version;
  }
  async function waitUntilPublished(name, version) {
    for (let attempt = 1; attempt <= verificationAttempts; attempt += 1) {
      if (await lookup(name, version)) return true;
      if (attempt < verificationAttempts) {
        log(`waiting for ${name}@${version} registry propagation (${attempt}/${verificationAttempts})`);
        await wait(verificationDelayMs);
      }
    }
    return false;
  }

  // Resolve every version and registry lookup before the first irreversible write.
  const plan = [];
  for (const name of names) {
    const version = workspaceVersion(name);
    plan.push({ name, version, exists: await lookup(name, version) });
  }
  for (const { name, version, exists } of plan) {
    if (exists) { log(`skip ${name}@${version} (already on the registry)`); continue; }
    if (dryRun) { log(`would publish ${name}@${version}`); continue; }
    const result = run(["publish", "-w", name, "--access", "public", `--registry=${REGISTRY}`]);
    const verified = result.status === 0
      ? await waitUntilPublished(name, version)
      : await lookup(name, version);
    if (!verified) {
      if (result.status !== 0) {
        throw new Error(`npm publish failed for ${name}@${version} (exit ${result.status ?? "null"}); registry verification failed${npmFailureDiagnostic(result)}`);
      }
      const waitSeconds = Math.ceil((verificationAttempts - 1) * verificationDelayMs / 1_000);
      throw new Error(`npm publish returned exit 0 for ${name}@${version}, but the registry did not expose that version after ${verificationAttempts} checks and ${waitSeconds}s of scheduled waits; rerun the release to skip verified versions${npmFailureDiagnostic(result)}`);
    }
    log(`${result.status === 0 ? "published" : "exists"} ${name}@${version}`);
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  if (args.some(arg => arg !== "--dry-run") || args.length > 1) throw new Error("Usage: node scripts/publish-workspaces.mjs [--dry-run]");
  const dryRun = args.includes("--dry-run");
  if (!dryRun && !process.env.NODE_AUTH_TOKEN && !process.env.NPM_TOKEN) {
    throw new Error("NODE_AUTH_TOKEN or NPM_TOKEN is required to publish from CI");
  }
  await publishWorkspaces({ dryRun });
}
