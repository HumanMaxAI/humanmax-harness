import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { mkdtemp, readFile, readdir, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { isAbsolute, join, resolve } from "node:path";
import { test } from "node:test";
import { realPath } from "./dependencies.ts";
import { defaultCreateOptions, fileDigest, generateProject } from "./generate.ts";

async function emptyDir(): Promise<string> {
  return mkdtemp(join(tmpdir(), "humanmax-generate-"));
}

test("preview default path does not include sg-core", () => {
  const options = defaultCreateOptions();
  assert.deepEqual(options.profiles, ["base"]);
  assert.equal(options.template, "tool-agent");
  assert.equal(options.language, "typescript");
});

test("named projects include actionable starter and security documentation", async () => {
  const destination = join(await emptyDir(), "sanguo-yanyi");
  generateProject({ destination, name: "sanguo-yanyi" });
  const readme = await readFile(join(destination, "README.md"), "utf8");
  const security = await readFile(join(destination, "SECURITY.md"), "utf8");
  const instructions = await readFile(join(destination, "AGENTS.md"), "utf8");
  const lock = JSON.parse(await readFile(join(destination, ".humanmax/generator.lock"), "utf8"));

  assert.match(readme, /^# sanguo-yanyi\n/);
  assert.match(readme, /npm install\nnpm start/);
  assert.match(readme, /npm start -- lookup/);
  assert.match(readme, /Show me the dry run first/);
  assert.match(readme, /\[SECURITY\.md\]\(\.\/SECURITY\.md\)/);
  assert.match(security, /^# Security for sanguo-yanyi\n/);
  assert.match(security, /Private reporting channel: not configured/);
  assert.match(security, /productionEnforcement.*unconfigured/);
  assert.doesNotMatch(security, /dev@humanmax\.ai|security@humanmax\.ai/);
  assert.match(instructions, /README\.md/);
  assert.match(instructions, /SECURITY\.md/);
  assert.match(instructions, /application behavior/);
  assert.deepEqual(lock.files["SECURITY.md"], { class: "mergeable", digest: fileDigest(security) });
});

test("default output installs published runtime dependencies without a checkout", () => {
  const files = generateProject({ destination: resolve("npm-consumer"), name: "npm-consumer", dryRun: true }).files;
  const manifest = JSON.parse(files.find(f => f.path === "package.json")!.contents);
  assert.deepEqual(manifest.dependencies, {
    "@humanmax/contracts": "0.2.0",
    "@humanmax/runtime-harness": "0.2.0",
  });
  assert.equal(manifest.devDependencies["@humanmax/cli"], "0.3.1");
  assert.equal(manifest.devDependencies.typescript, "5.9.2");
  assert.equal(manifest.engines.node, ">=26");
  assert.equal(manifest.devDependencies["@types/node"], "26.6.6");
  assert.equal(manifest.overrides, undefined);
  assert.doesNotMatch(JSON.stringify(manifest), /file:|\/src\/cli\.ts/);
  assert.equal(manifest.scripts.humanmax, "humanmax");
  assert.equal(manifest.scripts.build, "tsc -p tsconfig.json");
  assert.equal(manifest.scripts.typecheck, "tsc -p tsconfig.json --noEmit");
  const tsconfig = JSON.parse(files.find(f => f.path === "tsconfig.json")!.contents);
  assert.equal(tsconfig.compilerOptions.noEmit, undefined);
  assert.equal(tsconfig.compilerOptions.outDir, "dist");
  assert.equal(tsconfig.compilerOptions.rewriteRelativeImportExtensions, true);
  assert.match(files.find(f => f.path === "evals/gateway.eval.ts")!.contents, /export async function evaluate/);
  const workflow = files.find(f => f.path === ".github/workflows/humanmax.yml")!.contents;
  assert.match(workflow, /node-version: 26/);
  assert.match(workflow, /pull_request:/);
  assert.match(workflow, /GITHUB_STEP_SUMMARY/);
  assert.doesNotMatch(workflow, /pull_request_target|upload-artifact/);
});

test("dry-run reports files and writes nothing", async () => {
  const dest = await emptyDir();
  const plan = generateProject({
    destination: dest,
    name: "demo-agent",
    dryRun: true,
  });
  assert.ok(plan.files.some((file) => file.path === "src/index.ts"));
  assert.equal((await readdir(dest)).length, 0);
});

test("refuses a non-empty destination without apply", async () => {
  const dest = await emptyDir();
  await writeFile(join(dest, "README.md"), "mine\n");
  assert.throws(
    () =>
      generateProject({
        destination: dest,
        name: "demo-agent",
      }),
    /collision|non-empty|apply/i,
  );
});

test("apply writes a tool-agent with unconfigured production and no sg-core", async () => {
  const dest = await emptyDir();
  generateProject({
    destination: dest,
    name: "demo-agent",
    apply: true,
  });
  const project = await readFile(join(dest, ".humanmax/project.yaml"), "utf8");
  assert.match(project, /template: tool-agent/);
  assert.match(project, /productionEnforcement: unconfigured/);
  assert.match(project, /enforcementAdapter: local-review/);
  assert.doesNotMatch(project, /sg-core/);
  const lock = JSON.parse(
    await readFile(join(dest, ".humanmax/generator.lock"), "utf8"),
  );
  assert.equal(lock.template, "tool-agent");
  assert.ok(lock.files["src/index.ts"]);
});

// The `tmpdir()` parent is itself a symlink on macOS (`/var` -> `/private/var`).
// Before this was fixed, the emitted relative path was one segment short, npm
// wrote dangling symlinks into `node_modules/@humanmax/`, created no
// `node_modules/.bin`, and still exited 0.
test("every emitted file: dependency resolves to a real harness package", async () => {
  const dest = join(await emptyDir(), "demo-agent");
  const plan = generateProject({
    destination: dest,
    name: "demo-agent",
    dryRun: true,
    dependencyMode: "local-file",
  });
  const manifest = JSON.parse(
    plan.files.find((file) => file.path === "package.json")?.contents ?? "{}",
  );
  const specifiers = {
    ...manifest.dependencies,
    ...manifest.devDependencies,
  } as Record<string, string>;

  assert.deepEqual(Object.keys(specifiers).filter(name => name.startsWith("@humanmax/")).sort(), [
    "@humanmax/cli",
    "@humanmax/contracts",
    "@humanmax/core",
    "@humanmax/findings",
    "@humanmax/project-generator",
    "@humanmax/runtime-harness",
  ]);

  for (const [name, specifier] of Object.entries(specifiers).filter(([name]) => name.startsWith("@humanmax/"))) {
    assert.ok(specifier.startsWith("file:"), `${name} is not a file: specifier`);
    const target = specifier.slice("file:".length);
    assert.equal(isAbsolute(target), false, `${name} must stay relative`);
    // npm resolves a relative file: specifier against the real destination.
    const resolved = resolve(realPath(dest), target);
    assert.ok(
      existsSync(join(resolved, "package.json")),
      `${name} resolves to ${resolved}, which has no package.json`,
    );
    const linked = JSON.parse(
      await readFile(join(resolved, "package.json"), "utf8"),
    );
    assert.equal(linked.name, name);
  }
});
