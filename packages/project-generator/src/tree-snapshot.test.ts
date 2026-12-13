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
  [".humanmax/generator.lock", "generated", "sha256:b4f6d95f81a2c09888d6aaca87c644b01d4f91c76924b4f604cd51ad0f356911"],
  [".humanmax/packs.lock", "canonical", "sha256:c61c53f3bc895547c26b3d815fe5b8bacec168c73082c51af584e35c0022ec79"],
  [".humanmax/packs/base/README.md", "canonical", "sha256:eb5f69bd11937eba970e8bbe051c9a0eac6f7144eab8eb107ce276f38010c514"],
  [".humanmax/packs/base/rules/HMX-GEN-001.json", "canonical", "sha256:5f415c6a064f75258dba0061093fe5e6822ee8106a8a4b2ed24dad0762deebce"],
  [".humanmax/packs/base/rules/HMX-PACK-001.json", "canonical", "sha256:827ec1203740cd64cefdf11ddfb4a4c33dbc0fe5e90741453a54bd46d6c0f6d9"],
  [".humanmax/packs/base/rules/HMX-PROJ-001.json", "canonical", "sha256:d9d47e6be543c442f270c09915758296d9c00542a27081210b0ac0cd1f103d50"],
  [".humanmax/packs/base/rules/HMX-TOOL-004.json", "canonical", "sha256:e01f7a32a870204ef467f209a4ec0e80e41ed3615ee34661192c3987a7896a6f"],
  [".humanmax/project.yaml", "canonical", "sha256:3c8132c2c5641cdd7a44973654a168ce6b1ec0e3789dca7ebcc6740acb37778b"],
  [".humanmax/tools/knowledge-read.tool.yaml", "canonical", "sha256:4443d08e68a1ef6cc1fb5fe2e4a3c6e52852efd5a6c5e2a29021ecc960bac340"],
  [".humanmax/tools/refund-request.tool.yaml", "canonical", "sha256:858e96cb5b4c54e92f2bfddf3fa2c47aeb5b4973e1c91ebffd1adcb719e1497b"],
  ["AGENTS.md", "mergeable", "sha256:f27a795ff5386df37e6779f1591a125703efc3aadadcff98eb5c540439c9f6d0"],
  ["CHANGELOG.md", "user-owned", "sha256:b4a03b88c94a3c3b8af1f4e43b3aa2be5cd7c08fde3a7760d90b7568b5493227"],
  ["README.md", "mergeable", "sha256:7cc484e1783e453472385ea4912714ffcb05a34cdfbc186acc01e35a965288f0"],
  ["SECURITY.md", "mergeable", "sha256:35416321c3f212b62712421ce94a3ab4ef6364bfe26164005fb6bbc46af36132"],
  ["evals/gateway.eval.ts", "user-owned", "sha256:5ecccfd9efae2bcd2a735e4188079f7d5db811aa212493265848028195a92512"],
  ["package.json", "mergeable", "sha256:bb5373ab77875a3373e6b2d62992088e3dcbbc754d7a3802187a69b3054dd553"],
  ["skills/humanmax-agent-harness/SKILL.md", "mergeable", "sha256:ded9feeda3e4f0a47815da274088c01c45d7bc0f8346c73314baa5d4fb02596e"],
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
