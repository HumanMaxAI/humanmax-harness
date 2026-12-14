import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { generateProject } from "./generate.ts";

const npm = process.platform === "win32" ? "npm.cmd" : "npm";

/**
 * npm exports `npm_config_*` and `npm_lifecycle_*` into the workspace test run.
 * Leaking them into the generated project's install makes it inherit this
 * repository's prefix and workspace settings, which is not what a user gets.
 */
function cleanEnv(): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = {};
  for (const [key, value] of Object.entries(process.env)) {
    if (!key.toLowerCase().startsWith("npm_")) {
      env[key] = value;
    }
  }
  env.npm_config_audit = "false";
  env.npm_config_fund = "false";
  env.npm_config_update_notifier = "false";
  return env;
}

function run(args: string[], cwd: string) {
  return spawnSync(npm, args, { cwd, encoding: "utf8", env: cleanEnv() });
}

function detail(label: string, result: ReturnType<typeof run>): string {
  return `${label} exited ${result.status}\n--- stdout ---\n${result.stdout}\n--- stderr ---\n${result.stderr}`;
}

/**
 * The install path is the product path, so it is exercised with a real
 * `npm install` rather than hand-written symlinks. The generated project has
 * explicit local `file:` harness dependencies and
 * runs by default in `npm test`; compiler tooling is installed from npm.
 *
 * `tmpdir()` is deliberately not resolved through realpath here: on macOS it is
 * `/var/folders/...`, a symlink into `/private/var/...`, and that symlink hop is
 * exactly what used to break the emitted dependency paths.
 */
test("a generated project installs, links the CLI bin, and passes its own tests", { timeout: 600_000 }, (t) => {
  const dest = join(mkdtempSync(join(tmpdir(), "humanmax-install-")), "demo-agent");
  t.after(() => rmSync(dest, { recursive: true, force: true }));
  generateProject({ destination: dest, name: "demo-agent", dependencyMode: "local-file" });

  const install = run(["install"], dest);
  assert.equal(install.status, 0, detail("npm install", install));

  // Every explicit repository fixture dependency must resolve.
  for (const name of [
    "contracts",
    "runtime-harness",
    "cli",
    "core",
    "findings",
    "project-generator",
  ]) {
    const linked = join(dest, "node_modules", "@humanmax", name, "package.json");
    assert.ok(existsSync(linked), `node_modules/@humanmax/${name} is dangling`);
  }
  assert.ok(
    existsSync(join(dest, "node_modules", ".bin", "humanmax")),
    "node_modules/.bin/humanmax was not created",
  );

  for (const [id, effect] of [["ticket-update", "reversible-write"], ["ticket-read", "read"]] as const) {
    const add = run(["run", "humanmax", "--", "add", "tool", id, "--effect", effect], dest);
    assert.equal(add.status, 0, detail("add tool", add));
  }
  for (const script of ["build", "typecheck"]) {
    const result = run(["run", script], dest);
    assert.equal(result.status, 0, detail(script, result));
  }
  const compiled = spawnSync(process.execPath, ["dist/src/index.js"], { cwd: dest, encoding: "utf8" });
  assert.equal(compiled.status, 0, compiled.stderr);
  assert.equal(JSON.parse(compiled.stdout).writeExecuted, false);
  const lookup = run(["run", "--silent", "start", "--", "lookup", "--json"], dest);
  assert.equal(lookup.status, 0, lookup.stderr);
  assert.deepEqual(JSON.parse(lookup.stdout), { read: "ok", write: "skipped", writeExecuted: false });
  const guided = run(["run", "--silent", "start", "--", "lookup"], dest);
  assert.equal(guided.status, 0, guided.stderr);
  assert.match(guided.stdout, /Lookup only. No refund requested/);
  assert.match(guided.stdout, /Try next  npm start/);
  const invalid = run(["run", "--silent", "start", "--", "oops"], dest);
  assert.equal(invalid.status, 2);
  const evaluated = run(["run", "humanmax", "--", "test", "--format", "json"], dest);
  assert.equal(evaluated.status, 0, detail("gateway eval", evaluated));

  const test_ = run(["test"], dest);
  assert.equal(test_.status, 0, detail("npm test", test_));

  const doctor = run(["run", "humanmax", "--", "doctor", "--format", "json"], dest);
  assert.equal(doctor.status, 0, detail("humanmax doctor", doctor));
  const report = JSON.parse(doctor.stdout.slice(doctor.stdout.indexOf("{")));
  assert.equal(report.command, "doctor");
  assert.equal(report.results[0].template, "tool-agent");
  assert.equal(report.results[0].productionEnforcement, "unconfigured");
  assert.equal(report.results[0].enforcementAdapter, "local-review");

  function trial(id: string, exit: number) {
    const result = run(["run", "--silent", "humanmax", "--", "dev", "--tool", id,
      "--input", '{"query":"PRIVATE_SAMPLE"}', "--format", "json"], dest);
    assert.equal(result.status, exit, detail(id, result));
    assert.doesNotMatch(result.stdout + result.stderr, /PRIVATE_SAMPLE|PRIVATE_OUTPUT/);
    return JSON.parse(result.stdout);
  }
  assert.equal(trial("refund-request", 1).summary.needsHumanReview, 1);
  const write = trial("ticket-update", 1);
  assert.equal(write.summary.pass, 0);
  assert.equal(write.summary.needsHumanReview, 1);
  assert.deepEqual(write.results[0].events, ["tool.invoked", "tool.review"]);
  assert.equal(trial("ticket-read", 1).summary.unknown, 1);
  assert.equal(trial("not-declared", 2).summary.fail, 1);
  const path = join(dest, "src/tools.ts");
  const source = readFileSync(path, "utf8");
  writeFileSync(path, source.replace('throw new Error("Handler not connected: ticket-read");',
    'console.log(_input); if (Object(_input).query !== "PRIVATE_SAMPLE") throw new Error(); return "PRIVATE_OUTPUT";'));
  const read = trial("ticket-read", 0);
  assert.equal(read.summary.pass, 1);
  assert.deepEqual(read.results[0].events, ["tool.invoked", "tool.completed"]);
  writeFileSync(path, source.replace("ticket-read-input", "different-input"));
  assert.match(trial("ticket-read", 2).results[0].message, /matching registration/);
});
