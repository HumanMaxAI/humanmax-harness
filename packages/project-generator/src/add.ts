import { MAX_PACK_FILE_BYTES, readTextInside } from "./safe-fs.ts";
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

function handlerStub(id: string): string {
  return `export async function ${camelName(id)}Handler(_input: unknown): Promise<unknown> {
  throw new Error("Handler not connected: ${id}");
}`;
}

export function containsHandlerStub(source: string, id: string): boolean {
  return /^[a-z][a-z0-9-]*$/.test(id) && source.includes(handlerStub(id));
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

${handlerStub(request.id)}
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

  return planAddition(request, files, `Added a stub for the \`${request.id}\` tool (\`${request.effect}\`).`);
}

export const EVAL_RECIPES = ["undeclared-tool", "cancelled-run"] as const;
export type EvalRecipe = typeof EVAL_RECIPES[number];

function recipeSource(recipe: EvalRecipe): string {
  const cancelled = recipe === "cancelled-run";
  const reason = cancelled ? "run-cancelled" : "undeclared-tool";
  return `import { randomUUID } from "node:crypto";
import type { ResultState } from "@humanmax/contracts";
import { createApplication } from "../src/index.ts";

export async function evaluate(): Promise<ResultState> {
  const runtime = createApplication();
  const run = runtime.startRun({
    agentId: "default",
    budgets: { maxSteps: 4, maxToolCalls: 2, timeoutSeconds: 30 },
  });
  // Use a fresh ID so this check never targets a business tool.
  const id = "probe-" + randomUUID();
  ${cancelled ? "runtime.cancel(run.id);\n  " : ""}const result = await runtime.invokeTool(run.id, id, {});
  if (result.status !== "denied") return "FAIL";
  if (!result.reasonCodes?.length) return "UNKNOWN";
  if (!result.reasonCodes.includes("${reason}")) return "FAIL";

  const events = runtime.events(run.id).filter(event => event.runId === run.id && event.toolId === id);
  if (events.some(event => event.type === "tool.invoked" || event.type === "tool.completed")) return "FAIL";
  return events.some(event => event.type === "tool.denied" && event.redacted) ? "PASS" : "UNKNOWN";
}
`;
}

export function addEval(request: AddRequest & { recipe?: EvalRecipe }): GeneratePlan {
  assertIdentifier(request.id);
  const destination = request.destination;
  const path = `evals/${request.id}.eval.ts`;
  if (existsSync(join(destination, path)) && !request.apply) {
    throw new Error(`Eval already exists: ${request.id}`);
  }
  if (request.recipe !== undefined) {
    if (!EVAL_RECIPES.includes(request.recipe)) throw new Error("Unknown eval recipe");
    return planAddition(request, [file(path, "user-owned", recipeSource(request.recipe))],
      `Added the \`${request.id}\` eval using the \`${request.recipe}\` recipe.`);
  }
  const contents = `export const ${camelName(request.id).replace(/Tool$/, "Eval")} = {
  id: "${request.id}",
  resultWhenFailed: "FAIL",
  note: "Harness cannot rewrite FAIL, UNKNOWN, or NEEDS_HUMAN_REVIEW to PASS.",
};
`;
  return planAddition(request, [file(path, "user-owned", contents)],
    `Added a stub for the \`${request.id}\` eval.`);
}

function planAddition(request: AddRequest, files: GenerateFile[], note: string): GeneratePlan {
  const { destination } = request;
  const lockPath = ".humanmax/generator.lock";
  if (existsSync(join(destination, lockPath))) {
    const lock = JSON.parse(readTextInside(destination, lockPath));
    if (lock.files?.["CHANGELOG.md"]?.class === "user-owned") {
      const current = readTextInside(destination, "CHANGELOG.md");
      const updated = recordChange(current, note);
      if (Buffer.byteLength(updated) > MAX_PACK_FILE_BYTES) {
        throw new Error("Archive older releases before adding more entries to CHANGELOG.md.");
      }
      files.push(file("CHANGELOG.md", "user-owned", updated));
    }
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

function recordChange(current: string, note: string): string {
  const newline = current.includes("\r\n") ? "\r\n" : "\n";
  const heading = /^##[ \t]+(?:\[Unreleased\]|Unreleased)[ \t]*(?:\r?\n|$)/im.exec(current);
  const entry = "- " + note + newline;
  if (heading) {
    const start = heading.index + heading[0].length;
    const before = current.slice(0, start);
    const rest = current.slice(start);
    const gap = before.endsWith("\n") ? newline : newline + newline;
    return before + gap + entry + (rest.startsWith(newline) ? rest.slice(newline.length) : rest);
  }
  // A release may have renamed the previous Unreleased heading.
  const release = current.search(/^##[ \t]+/m);
  const at = release < 0 ? current.length : release;
  const before = current.slice(0, at);
  const gap = !before || before.endsWith(newline + newline) ? "" : before.endsWith(newline) ? newline : newline + newline;
  return before + gap + "## [Unreleased]" + newline + newline + entry + newline + current.slice(at);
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
