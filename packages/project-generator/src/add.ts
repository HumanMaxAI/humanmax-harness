import { readTextInside } from "./safe-fs.ts";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import {
  isEffectful,
  requiredGateway,
  type EffectClass,
  type FileOwnershipClass,
} from "@humanmax/contracts";
import {
  defaultCreateOptions,
  fileDigest,
  type GenerateFile,
  type GeneratePlan,
  writeGeneratedFiles,
} from "./generate.ts";

export type AddRequest = {
  destination: string;
  id: string;
  dryRun?: boolean;
  apply?: boolean;
};

export type AddToolRequest = AddRequest & {
  effect: EffectClass;
};

function assertIdentifier(id: string): void {
  if (!/^[a-z][a-z0-9-]*$/.test(id)) {
    throw new Error(`Invalid identifier: ${id}`);
  }
}

function camelName(id: string): string {
  const camel = id.replace(/-([a-z0-9])/g, (_, char: string) => char.toUpperCase());
  return `${camel}Tool`;
}

export function addTool(request: AddToolRequest): GeneratePlan {
  assertIdentifier(request.id);
  const destination = request.destination;
  const yamlPath = `.humanmax/tools/${request.id}.tool.yaml`;
  if (existsSync(join(destination, yamlPath))) {
    throw new Error(`Tool identifier already exists: ${request.id}`);
  }

  const gateway = requiredGateway(request.effect);
  const idempotency = isEffectful(request.effect) ? "required" : "not-applicable";
  const yaml = `apiVersion: humanmax.ai/harness/v1alpha1
kind: Tool
metadata:
  id: ${request.id}
spec:
  effectClass: ${request.effect}
  gateway: ${gateway}
  inputSchemaRef: "#/schemas/${request.id}-input"
  outputSchemaRef: "#/schemas/${request.id}-output"
  ${isEffectful(request.effect) ? `resourceScope: ${request.id}\n  ` : ""}idempotency: ${idempotency}
`;
  const constName = camelName(request.id);
  const existingTools = readTextInside(destination, "src/tools.ts");
  if (existingTools.includes(`export const ${constName}:`)) {
    throw new Error(`Tool name collision: ${constName}`);
  }
  const registryPath = "src/registry.ts";
  if (!existsSync(join(destination, registryPath))) {
    throw new Error("Missing src/registry.ts. Review the new starter before adding tools.");
  }
  const registry = readTextInside(destination, registryPath);
  const lock = JSON.parse(readTextInside(destination, ".humanmax/generator.lock"));
  const registration = lock.files?.[registryPath];
  if (registration?.class !== "generated" || registration.digest !== fileDigest(registry)
      || !registry.includes("  return runtime;") || !registry.includes("const registerTool:")) {
    throw new Error("Restore src/registry.ts from its generated baseline before adding tools.");
  }
  const updatedRegistry = registry.replace("  return runtime;",
    `  registerTool(tools.${constName}, tools.${constName}Handler);\n  return runtime;`);
  const toolsSource = `${existingTools.trimEnd()}

export const ${constName}: Tool = {
  apiVersion: "humanmax.ai/harness/v1alpha1",
  kind: "Tool",
  metadata: { id: "${request.id}" },
  spec: {
    effectClass: "${request.effect}",
    gateway: "${gateway}",
    inputSchemaRef: "#/schemas/${request.id}-input",
    outputSchemaRef: "#/schemas/${request.id}-output",
    ${isEffectful(request.effect) ? `resourceScope: "${request.id}",\n    ` : ""}idempotency: "${idempotency}",
  },
};

export async function ${constName}Handler(_input: unknown): Promise<unknown> {
  throw new Error("Handler not connected: ${request.id}");
}
`;
  const testSource = `import assert from "node:assert/strict";
import { test } from "node:test";
import { createApplication } from "../src/index.ts";

test("${request.id} uses the application gateway", async () => {
  const runtime = createApplication();
  const run = runtime.startRun({
    agentId: "default",
    budgets: { maxSteps: 4, maxToolCalls: 2, timeoutSeconds: 30 },
  });
  const invocation = runtime.invokeTool(run.id, "${request.id}", {});
  ${isEffectful(request.effect)
    ? 'assert.equal((await invocation).status, "review");'
    : `await assert.rejects(invocation, /Handler not connected: ${request.id}/);`}
});
`;

  const files: GenerateFile[] = [
    file(registryPath, "generated", updatedRegistry),
    file(yamlPath, "canonical", yaml),
    file("src/tools.ts", "user-owned", toolsSource),
    file(`tests/${request.id}.test.ts`, "user-owned", testSource),
  ];

  const agentPath = ".humanmax/agents/default.agent.yaml";
  const agent = readTextInside(destination, agentPath);
  if (lock.files?.[agentPath]?.digest !== fileDigest(agent) || !agent.includes("  tools:\n")) {
    throw new Error("Review changes to the default agent before adding tools.");
  }
  if (!agent.split("\n").includes(`    - ${request.id}`)) {
    files.push(file(agentPath, "canonical",
      agent.replace("  tools:\n", `  tools:\n    - ${request.id}\n`)));
  }

  const plan: GeneratePlan = {
    destination,
    name: request.id,
    options: defaultCreateOptions(),
    files,
    wrote: false,
  };
  if (request.dryRun) {
    return plan;
  }
  writeGeneratedFiles(destination, files);
  updateLock(destination, files);
  plan.wrote = true;
  return plan;
}

export function addEval(request: AddRequest): GeneratePlan {
  assertIdentifier(request.id);
  const destination = request.destination;
  const path = `evals/${request.id}.eval.ts`;
  if (existsSync(join(destination, path)) && !request.apply) {
    throw new Error(`Eval already exists: ${request.id}`);
  }
  const contents = `export const ${camelName(request.id).replace(/Tool$/, "Eval")} = {
  id: "${request.id}",
  resultWhenFailed: "FAIL",
  note: "Harness cannot rewrite FAIL, UNKNOWN, or NEEDS_HUMAN_REVIEW to PASS.",
};
`;
  const files = [file(path, "user-owned", contents)];
  const plan: GeneratePlan = {
    destination,
    name: request.id,
    options: defaultCreateOptions(),
    files,
    wrote: false,
  };
  if (request.dryRun) {
    return plan;
  }
  writeGeneratedFiles(destination, files);
  updateLock(destination, files);
  plan.wrote = true;
  return plan;
}

function file(
  path: string,
  ownership: FileOwnershipClass,
  contents: string,
): GenerateFile {
  return { path, ownership, contents };
}

function updateLock(destination: string, files: GenerateFile[]): void {
  const lockPath = join(destination, ".humanmax/generator.lock");
  if (!existsSync(lockPath)) {
    return;
  }
  const lock = JSON.parse(readFileSync(lockPath, "utf8")) as {
    files?: Record<string, { class: string; digest: string }>;
  };
  lock.files ??= {};
  for (const item of files) {
    lock.files[item.path] = {
      class: item.ownership,
      digest: fileDigest(item.contents),
    };
  }
  writeGeneratedFiles(destination, [
    file(
      ".humanmax/generator.lock",
      "generated",
      `${JSON.stringify(lock, null, 2)}\n`,
    ),
  ]);
}
