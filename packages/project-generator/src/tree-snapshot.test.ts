import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileDigest, generateProject } from "./generate.ts";

/**
 * Snapshot of the `tool-agent` + `base` file tree. Any change to a generated
 * path, ownership class, or byte of content changes a digest here, so it lands
 * as an explicit reviewable diff rather than an invisible drift.
 *
 * Regenerate deliberately, never to make a red test green:
 *   node --test --experimental-strip-types src/tree-snapshot.test.ts
 * then copy the digests the failure prints.
 *
 * Published dependencies are destination-independent; all bytes are pinned.
 */
const EXPECTED: ReadonlyArray<readonly [string, string, string]> = [
  [".env.example", "generated", "sha256:c32c4ff3fdaef8cea31ca176b135ba14be61c7dfa896144ceb5931b144351e28"],
  [".github/workflows/humanmax.yml", "mergeable", "sha256:d31f71636e9af9322b80e2264d3ba8d594b0e3fb8f9d07477644a30a7dc519bf"],
  [".gitignore", "generated", "sha256:74bcb3720c039004ac1f9031e5a19947746fa125eefc8b6db781dde15d70892d"],
  [".humanmax/agents/default.agent.yaml", "canonical", "sha256:6c8660f45e5b9d211f84033376b2dc7fd5d242960f2afc73f168657e2fc1d375"],
  [".humanmax/generator.lock", "generated", "sha256:324d90e0c654a346c60552076950b50f9793d801149c52151cfc674b97697b94"],
  [".humanmax/packs.lock", "canonical", "sha256:c61c53f3bc895547c26b3d815fe5b8bacec168c73082c51af584e35c0022ec79"],
  [".humanmax/packs/base/README.md", "canonical", "sha256:eb5f69bd11937eba970e8bbe051c9a0eac6f7144eab8eb107ce276f38010c514"],
  [".humanmax/packs/base/rules/HMX-GEN-001.json", "canonical", "sha256:5f415c6a064f75258dba0061093fe5e6822ee8106a8a4b2ed24dad0762deebce"],
  [".humanmax/packs/base/rules/HMX-PACK-001.json", "canonical", "sha256:827ec1203740cd64cefdf11ddfb4a4c33dbc0fe5e90741453a54bd46d6c0f6d9"],
  [".humanmax/packs/base/rules/HMX-PROJ-001.json", "canonical", "sha256:d9d47e6be543c442f270c09915758296d9c00542a27081210b0ac0cd1f103d50"],
  [".humanmax/packs/base/rules/HMX-TOOL-004.json", "canonical", "sha256:e01f7a32a870204ef467f209a4ec0e80e41ed3615ee34661192c3987a7896a6f"],
  [".humanmax/project.yaml", "canonical", "sha256:481954adb40ffeb69ff5db38cc232c3ca8029be58cbd41a2b8d88e5b6e62a942"],
  [".humanmax/tools/knowledge-read.tool.yaml", "canonical", "sha256:4443d08e68a1ef6cc1fb5fe2e4a3c6e52852efd5a6c5e2a29021ecc960bac340"],
  [".humanmax/tools/refund-request.tool.yaml", "canonical", "sha256:858e96cb5b4c54e92f2bfddf3fa2c47aeb5b4973e1c91ebffd1adcb719e1497b"],
  ["AGENTS.md", "mergeable", "sha256:f27a795ff5386df37e6779f1591a125703efc3aadadcff98eb5c540439c9f6d0"],
  ["CHANGELOG.md", "user-owned", "sha256:b4a03b88c94a3c3b8af1f4e43b3aa2be5cd7c08fde3a7760d90b7568b5493227"],
  ["README.md", "mergeable", "sha256:4d98049732a46a32f3f4f68da52b4daaebfae590b3d6644e4ce9f0c8a032b505"],
  ["SECURITY.md", "mergeable", "sha256:35416321c3f212b62712421ce94a3ab4ef6364bfe26164005fb6bbc46af36132"],
  ["evals/gateway.eval.ts", "user-owned", "sha256:5ecccfd9efae2bcd2a735e4188079f7d5db811aa212493265848028195a92512"],
  ["package.json", "mergeable", "sha256:b01d0b819c8673e6320bb3d17ac498d3d7e9770326c7bcfa131fa508a817c7f7"],
  ["skills/humanmax-agent-harness/SKILL.md", "mergeable", "sha256:8108f3a3f142a7f77ff7f4a6e22d096d7cedcfade81f32f66904dfafce88f33a"],
  ["src/index.ts", "user-owned", "sha256:c8bec13887074d42de5e22f2672d15e3d7f3291dc290a58536745296d835d5c9"],
  ["src/registry.ts", "generated", "sha256:63d25bb56a4ac37f27d4812f2cc13985d1e5dc7edc2ffb103301e313edf69a54"],
  ["src/tools.ts", "user-owned", "sha256:ab489597eed209c22cbae24a88930ef74d59423d9e65f366477507844231803c"],
  ["tests/gateway.test.ts", "user-owned", "sha256:6b58efe944c366cbb63432288bb864b1a965b62a725d28383649c8a6c1aaf1fa"],
  ["tsconfig.json", "mergeable", "sha256:64b573b6b1bc7b102a9584a4a72513447d98f6c4d1cdd44b9474bfbd123e2f77"],
];

function snapshot() {
  const dest = join(mkdtempSync(join(tmpdir(), "humanmax-snapshot-")), "demo-agent");
  const plan = generateProject({
    destination: dest,
    name: "demo-agent",
    dryRun: true,
  });
  return plan.files
    .map(
      (file) =>
        [file.path, file.ownership, fileDigest(file.contents)] as const,
    )
    .sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));
}

test("tool-agent generates a deterministic, snapshot-pinned file tree", () => {
  assert.deepEqual(snapshot(), EXPECTED);
});

test("tool-agent generation is byte-identical across destinations", () => {
  assert.deepEqual(snapshot(), snapshot());
});

test("generator.lock digests every generated file", () => {
  const dest = join(mkdtempSync(join(tmpdir(), "humanmax-snapshot-")), "demo-agent");
  const plan = generateProject({
    destination: dest,
    name: "demo-agent",
    dryRun: true,
  });
  const lockFile = plan.files.find((file) => file.path === ".humanmax/generator.lock");
  assert.ok(lockFile);
  const lock = JSON.parse(lockFile.contents);

  const expected = plan.files.filter((file) => file.path !== ".humanmax/generator.lock");
  assert.deepEqual(Object.keys(lock.files).sort(), expected.map((f) => f.path).sort());
  for (const file of expected) {
    assert.equal(lock.files[file.path].class, file.ownership, file.path);
    assert.equal(lock.files[file.path].digest, fileDigest(file.contents), file.path);
  }
});
