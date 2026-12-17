import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdtemp, mkdir, readFile, writeFile, rm, rename, lstat } from "node:fs/promises";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

// This temporary registry serves all eight exact release candidate tarballs.
// External dependencies come from public npm; no repository symlinks or package rewrites are used.
const execute = promisify(execFile);
const repo = fileURLToPath(new URL("../../../", import.meta.url));
const root = await mkdtemp(join(tmpdir(), "humanmax-distribution-"));
const records = [];
const candidates = new Map();
const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => !key.toLowerCase().startsWith("npm_")));
Object.assign(env, { npm_config_audit: "false", npm_config_fund: "false", npm_config_update_notifier: "false" });
let server;
async function run(command, args, cwd, expected = 0) {
  let result;
  try { result = { ...await execute(command, args, { cwd, env, timeout: 120_000, maxBuffer: 4 * 1024 * 1024 }), code: 0 }; }
  catch (error) { result = error; }
  records.push({ command, args, cwd, exit: result.code, stdout: result.stdout, stderr: result.stderr });
  assert.equal(result.code, expected, `${command} ${args.join(" ")}\n${result.stdout ?? ""}\n${result.stderr ?? ""}`);
  return result.stdout;
}
const npm = process.platform === "win32" ? "npm.cmd" : "npm";
try {
  // Every package is part of the Node 26 release. Verify the complete candidate graph.
  for (const directory of ["contracts", "findings", "core", "runtime-harness", "project-generator", "cli", "create-humanmax-agent", "humanmax"]) {
    const manifest = JSON.parse(await readFile(join(repo, "packages", directory, "package.json"), "utf8"));
    const packed = JSON.parse(await run(npm, ["pack", "-w", manifest.name, "--pack-destination", root, "--json"], repo));
    // npm 11 returns an array. npm 12 keys workspace results by name.
    const pack = Array.isArray(packed) ? packed[0] : packed[manifest.name];
    assert.equal(pack?.id, `${manifest.name}@${manifest.version}`);
    const bytes = await readFile(join(root, pack.filename));
    assert.equal(`sha512-${createHash("sha512").update(bytes).digest("base64")}`, pack.integrity);
    candidates.set(manifest.name, { manifest, pack, bytes });
  }
  let registry;
  server = createServer((request, response) => {
    const url = new URL(request.url, registry);
    if (request.method !== "GET") { response.writeHead(405).end(); return; }
    const pathname = decodeURIComponent(url.pathname.slice(1));
    for (const { bytes, pack } of candidates.values()) {
      if (pathname === `tarballs/${pack.filename}`) {
        response.writeHead(200, { "content-type": "application/octet-stream" }).end(bytes); return;
      }
    }
    const candidate = candidates.get(pathname);
    if (candidate) {
      const { manifest, pack } = candidate;
      response.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify({
        name: manifest.name, "dist-tags": { latest: manifest.version },
        versions: { [manifest.version]: { ...manifest, dist: {
          tarball: `${registry}/tarballs/${pack.filename}`, integrity: pack.integrity, shasum: pack.shasum,
        } } },
      }));
      return;
    }
    response.writeHead(302, { location: `https://registry.npmjs.org${url.pathname}${url.search}` }).end();
  });
  await new Promise((resolve, reject) => { server.once("error", reject); server.listen(0, "127.0.0.1", resolve); });
  registry = `http://127.0.0.1:${server.address().port}`;
  const bootstrap = join(root, "bootstrap");
  const project = join(root, "agent");
  await mkdir(bootstrap);
  await writeFile(join(bootstrap, "package.json"), '{"private":true,"type":"module"}\n');
  await run(npm, ["install", `create-humanmax-agent@${candidates.get("create-humanmax-agent").manifest.version}`, `humanmax@${candidates.get("humanmax").manifest.version}`, "--ignore-scripts", "--registry", registry], bootstrap);
  const aliasVersion = await run(process.execPath, [join(bootstrap, "node_modules/.bin/humanmax"), "--version"], bootstrap);
  assert.equal(aliasVersion.trim(), candidates.get("@humanmax/cli").manifest.version);
  await run(process.execPath, [join(bootstrap, "node_modules/.bin/create-humanmax-agent"), project, "--defaults"], bootstrap);
  const manifest = JSON.parse(await readFile(join(project, "package.json"), "utf8"));
  assert.match(await readFile(join(project, "README.md"), "utf8"), /^# agent\n/);
  const security = await readFile(join(project, "SECURITY.md"), "utf8");
  assert.match(security, /^# Security for agent\n/);
  assert.match(security, /Private reporting channel: not configured/);
  const receipt = JSON.parse(await readFile(join(project, ".humanmax/generator.lock"), "utf8"));
  assert.equal(receipt.files["SECURITY.md"].class, "mergeable");
  assert.doesNotMatch(JSON.stringify(manifest), /file:|bootstrap|node_modules\/.*\/src\//);
  assert.equal(manifest.overrides, undefined);
  assert.equal(manifest.dependencies["@humanmax/runtime-harness"], candidates.get("@humanmax/runtime-harness").manifest.version);
  assert.equal(manifest.engines.node, ">=26");
  assert.equal(manifest.devDependencies["@humanmax/cli"], candidates.get("@humanmax/cli").manifest.version);
  await rm(bootstrap, { recursive: true, force: true });
  await run(npm, ["install", "--ignore-scripts", "--registry", registry], project);
  await run(npm, ["ci", "--ignore-scripts", "--registry", registry], project);
  await run(npm, ["ls", "--all"], project);
  for (const name of ["cli", "runtime-harness", "contracts", "project-generator", "core", "findings"]) {
    const installed = join(project, "node_modules/@humanmax", name);
    assert.equal((await lstat(installed)).isSymbolicLink(), false);
    const manifest = JSON.parse(await readFile(join(installed, "package.json"), "utf8"));
    assert.equal(manifest.version, candidates.get(`@humanmax/${name}`).manifest.version);
    assert.equal(manifest.engines.node, ">=26");
  }
  // Moving the project proves generated paths do not refer back to its original
  // location. The bootstrap is already gone before npm installs anything.
  const moved = join(root, "moved-agent");
  await rename(project, moved);
  for (const script of ["build", "typecheck", "start", "test"]) await run(npm, ["run", script], moved);
  await run(process.execPath, ["dist/src/index.js"], moved);
  async function cli(args, expected = 0) {
    const response = JSON.parse(await run(npm, ["run", "--silent", "humanmax", "--", ...args, "--format", "json"], moved, expected));
    assert.equal(response.versions.cli, candidates.get("@humanmax/cli").manifest.version);
    return response;
  }
  const doctor = await cli(["doctor"]);
  assert.equal(doctor.summary.fail, 0);
  const dev = await cli(["dev"]);
  assert.equal(dev.results[0].read, "ok");
  assert.equal(dev.results[0].write, "review");
  assert.equal(dev.results[0].productionEnforcement, "unconfigured");
  assert.equal(dev.results[0].writeExecuted, false);
  assert.equal(dev.results[0].refund.tool, "refund-request");
  assert.equal(dev.results[0].order.orderId, "demo-42");
  assert.equal(doctor.results[0].tools.length, 2);
  const tests = await cli(["test"]);
  assert.equal(tests.summary.pass, 2);
  assert.equal(tests.summary.unknown, 0);
  await cli(["generate", "--check"]);
  await cli(["check"]);
  await cli(["upgrade", "--dry-run"]);
  await cli(["add", "tool", "distribution-write", "--effect", "reversible-write", "--dry-run"]);
  await cli(["add", "tool", "distribution-write", "--effect", "reversible-write"]);
  const added = await cli(["doctor", "--fix-prompt"]);
  assert.equal(added.results[0].tools.find(tool => tool.id === "distribution-write").handler, "stub-found");
  assert.match(added.results[0].fixPrompt, /generated stub/);
  assert.equal((await cli(["dev", "--tool", "distribution-write"], 1)).summary.needsHumanReview, 1);
  assert.match(await readFile(join(moved, "CHANGELOG.md"), "utf8"), /distribution-write/);
  await cli(["test"]);
  await cli(["generate", "--check"]);
  await cli(["add", "eval", "stop-check", "--recipe", "cancelled-run"]);
  await cli(["add", "eval", "unknown-tool", "--recipe", "undeclared-tool"]);
  for (const script of ["build", "typecheck"]) await run(npm, ["run", script], moved);
  assert.equal((await cli(["test"])).summary.pass, 4);
  await cli(["add", "eval", "distribution"]);
  const incomplete = await cli(["test"], 1);
  assert.equal(incomplete.summary.unknown, 1);
  console.log("distribution: PASS; packed bootstrap → independent npm install/ci → relocate → build/typecheck/start → tests/evals → CLI checks/add; exit=0");
} finally {
  if (server) await new Promise(resolve => server.close(resolve));
  await writeFile(join(root, "evidence.json"), JSON.stringify(records, null, 2));
  if (process.env.HUMANMAX_KEEP_DISTRIBUTION === "1") console.log(`Distribution evidence: ${root}`);
  else await rm(root, { recursive: true, force: true });
}
