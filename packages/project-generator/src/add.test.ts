import assert from "node:assert/strict";
import { mkdtemp, readFile, readdir, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { addEval, addTool } from "./add.ts";
import { generateProject } from "./generate.ts";

async function generated(): Promise<string> {
  const dest = await mkdtemp(join(tmpdir(), "humanmax-add-"));
  generateProject({ destination: dest, name: "demo-agent", apply: true });
  return dest;
}

test("add tool dry-run reports files and writes nothing extra", async () => {
  const dest = await generated();
  const before = (await readdir(join(dest, ".humanmax/tools"))).sort();
  const plan = addTool({
    destination: dest,
    id: "ticket-read",
    effect: "read",
    dryRun: true,
  });
  assert.ok(plan.files.some((file) => file.path.endsWith("ticket-read.tool.yaml")));
  assert.equal(plan.wrote, false);
  assert.deepEqual((await readdir(join(dest, ".humanmax/tools"))).sort(), before);
});

test("add tool writes declaration, source, and a gateway test", async () => {
  const dest = await generated();
  const plan = addTool({
    destination: dest,
    id: "notes-archive",
    effect: "reversible-write",
  });
  assert.equal(plan.wrote, true);
  const yaml = await readFile(
    join(dest, ".humanmax/tools/notes-archive.tool.yaml"),
    "utf8",
  );
  assert.match(yaml, /effectClass: reversible-write/);
  assert.match(yaml, /gateway: required/);
  const tools = await readFile(join(dest, "src/tools.ts"), "utf8");
  assert.match(tools, /notes-archive/);
  const testSource = await readFile(join(dest, "tests/notes-archive.test.ts"), "utf8");
  assert.match(testSource, /createApplication/);
  assert.doesNotMatch(testSource, /skip gateway|direct client/i);
});

test("add tool refuses an existing identifier", async () => {
  const dest = await generated();
  assert.throws(
    () =>
      addTool({
        destination: dest,
        id: "knowledge-read",
        effect: "read",
      }),
    /collision|exists/i,
  );
});

test("add eval writes a stub that cannot rewrite FAIL to PASS", async () => {
  const dest = await generated();
  addEval({ destination: dest, id: "prompt-injection" });
  const contents = await readFile(join(dest, "evals/prompt-injection.eval.ts"), "utf8");
  assert.match(contents, /FAIL/);
  assert.match(contents, /cannot rewrite/);
});

test("tool and eval plans maintain Unreleased and preserve prior releases", async () => {
  const destination = await generated();
  const path = join(destination, "CHANGELOG.md");
  const starter = await readFile(path, "utf8");
  assert.match(starter, /^# Changelog\n\n## \[Unreleased\]/);
  const released = starter.replace("[Unreleased]", "[1.0.0] - 2026-12-13").replaceAll("\n", "\r\n");
  await writeFile(path, released);
  const preview = addEval({ destination, id: "sample", dryRun: true });
  const planned = preview.files.find(item => item.path === "CHANGELOG.md");
  assert.equal(planned?.ownership, "user-owned");
  assert.equal(await readFile(path, "utf8"), released);
  addEval({ destination, id: "sample" });
  const updated = await readFile(path, "utf8");
  assert.equal(updated, planned?.contents);
  assert.match(updated, /## \[Unreleased\]\r\n\r\n- Added a stub for the .sample. eval/);
  await writeFile(path, updated.replace("- Added", "- My own note\r\n- Added"));
  addTool({ destination, id: "ticket-read", effect: "read" });
  const final = await readFile(path, "utf8");
  assert.match(final, /ticket-read.*\r\n- My own note\r\n- Added.*sample/);
  assert.ok(final.endsWith(released.slice(released.indexOf("## "))));
  assert.doesNotMatch(final, /(?<!\r)\n/);
  generateProject({ destination, name: "demo-agent", apply: true });
  assert.equal(await readFile(path, "utf8"), final);
});

test("eval recipes record their purpose without claiming a result", async () => {
  const destination = await generated();
  const plan = addEval({ destination, id: "stop-check", recipe: "cancelled-run" });
  assert.match(plan.files[0]!.contents, /runtime.cancel\(run.id\)/);
  const notes = await readFile(join(destination, "CHANGELOG.md"), "utf8");
  assert.match(notes, /stop-check.*cancelled-run/);
  assert.doesNotMatch(notes, /stub|PASS/);
});
