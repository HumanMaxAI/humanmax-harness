import { createHash } from "node:crypto";
import { existsSync, lstatSync, mkdirSync, readdirSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import type { FileOwnershipClass } from "@humanmax/contracts";
import { harnessDependencies, type DependencyMode } from "./dependencies.ts";
import { readTextInside } from "./safe-fs.ts";
import { generatedPackFiles } from "./pack-lock.ts";

export const PREVIEW_TEMPLATE = "tool-agent" as const;
export const PREVIEW_PROFILE = "base" as const;
export const GENERATOR_VERSION = "0.3.0";

export function defaultCreateOptions() {
  return {
    language: "typescript" as const,
    template: PREVIEW_TEMPLATE,
    modelAdapter: "generic" as const,
    autonomy: "assisted" as const,
    profiles: [PREVIEW_PROFILE] as const,
    ci: "github" as const,
  };
}

export type CreateOptions = ReturnType<typeof defaultCreateOptions>;

export type GenerateFile = {
  path: string;
  contents: string;
  ownership: FileOwnershipClass;
};

export type GeneratePlan = {
  destination: string;
  name: string;
  options: CreateOptions;
  files: GenerateFile[];
  wrote: boolean;
};

export type GenerateRequest = {
  destination: string;
  name: string;
  dryRun?: boolean;
  apply?: boolean;
  options?: Partial<CreateOptions>;
  /** Explicit repository fixture mode; the create CLI always uses published dependencies. */
  dependencyMode?: DependencyMode;
};

export function generateProject(request: GenerateRequest): GeneratePlan {
  const options = { ...defaultCreateOptions(), ...request.options };
  if (options.template !== "tool-agent") {
    throw new Error("Preview only generates the tool-agent template");
  }
  if (options.language !== "typescript") {
    throw new Error("Preview only generates TypeScript");
  }
  const destination = resolve(request.destination);
  const existingLog = request.apply && lstatSync(join(destination, "CHANGELOG.md"), { throwIfNoEntry: false })
    ? readTextInside(destination, "CHANGELOG.md") : undefined;
  const files = renderFiles(request.name, destination, options, request.dependencyMode ?? "published", existingLog);
  const plan: GeneratePlan = {
    destination,
    name: request.name,
    options,
    files: existingLog === undefined ? files : files.filter(item => item.path !== "CHANGELOG.md"),
    wrote: false,
  };

  if (request.dryRun) {
    return plan;
  }

  const collision = hasCollision(destination);
  if (collision && !request.apply) {
    throw new Error(
      `Refusing to write a non-empty destination without apply: ${destination}`,
    );
  }

  writeGeneratedFiles(destination, plan.files);
  plan.wrote = true;
  return plan;
}

function hasCollision(destination: string): boolean {
  if (!existsSync(destination)) {
    return false;
  }
  try {
    return readdirSync(destination).length > 0;
  } catch {
    return true;
  }
}

function renderFiles(
  name: string,
  destination: string,
  options: CreateOptions,
  dependencyMode: DependencyMode,
  existingLog?: string,
): GenerateFile[] {
  const lockFiles: Record<string, { class: FileOwnershipClass; digest: string }> =
    {};

  const pack = generatedPackFiles();
  const files: GenerateFile[] = [
    file("package.json", "mergeable", packageJson(name, destination, dependencyMode)),
    file("tsconfig.json", "mergeable", tsconfig()),
    file("CHANGELOG.md", "user-owned", existingLog ?? `# Changelog

## [Unreleased]

- Created the TypeScript starter with a sample order lookup and a refund request that stops for review.
`),
    file("README.md", "mergeable", readme(name, dependencyMode)),
    file("SECURITY.md", "mergeable", securityMd(name)),
    file("AGENTS.md", "mergeable", agentsMd()),
    file(".gitignore", "generated", gitignore()),
    file(".env.example", "generated", "# No provider credentials required for the fixture run.\n"),
    file(".humanmax/project.yaml", "canonical", projectYaml(name, options)),
    file(".humanmax/packs.lock", "canonical", packsLock(pack.digest)),
    ...pack.files,
    file(".humanmax/agents/default.agent.yaml", "canonical", agentYaml()),
    file(
      ".humanmax/tools/knowledge-read.tool.yaml",
      "canonical",
      toolYaml("knowledge-read", "read", "not-applicable", "not-applicable"),
    ),
    file(
      ".humanmax/tools/refund-request.tool.yaml",
      "canonical",
      toolYaml("refund-request", "reversible-write", "required", "required"),
    ),
    file("src/tools.ts", "user-owned", toolsTs()),
    file("src/registry.ts", "generated", registryTs()),
    file("src/index.ts", "user-owned", indexTs()),
    file("tests/gateway.test.ts", "user-owned", gatewayTestTs()),
    file("evals/gateway.eval.ts", "user-owned", gatewayEvalTs()),
    file(
      "skills/humanmax-agent-harness/SKILL.md",
      "mergeable",
      generatedSkillMd(),
    ),
    file(".github/workflows/humanmax.yml", "mergeable", workflowYml()),
  ];

  for (const item of files) {
    lockFiles[item.path] = {
      class: item.ownership,
      digest: fileDigest(item.contents),
      ...(item.path === "README.md" ? { managedDigest: managedReadmeDigest(item.contents) } : {}),
    };
  }

  files.push(
    file(
      ".humanmax/generator.lock",
      "generated",
      `${JSON.stringify(
        {
          generatorVersion: GENERATOR_VERSION,
          template: options.template,
          profiles: [...options.profiles],
          files: lockFiles,
        },
        null,
        2,
      )}\n`,
    ),
  );
  return files;
}

function file(
  path: string,
  ownership: FileOwnershipClass,
  contents: string,
): GenerateFile {
  return { path, ownership, contents };
}

export function fileDigest(contents: string): string {
  return `sha256:${createHash("sha256").update(contents).digest("hex")}`;
}

export function writeGeneratedFiles(
  destination: string,
  files: GenerateFile[],
): void {
  for (const file of files) {
    const fullPath = join(destination, file.path);
    mkdirSync(dirname(fullPath), { recursive: true });
    writeFileSync(fullPath, file.contents);
  }
}

function packageJson(name: string, destination: string, mode: DependencyMode): string {
  const { dependencies, devDependencies } = harnessDependencies(destination, mode);
  // Only explicit repository fixtures pin transitive packages to a local checkout.
  const overrides = { ...dependencies, ...devDependencies };
  return `${JSON.stringify(
    {
      name,
      version: "0.0.0",
      private: true,
      type: "module",
      engines: { node: ">=26" },
      scripts: {
        build: "tsc -p tsconfig.json",
        typecheck: "tsc -p tsconfig.json --noEmit",
        start: "node --experimental-strip-types src/index.ts",
        test: "node --test --experimental-strip-types tests/*.test.ts",
        humanmax: "humanmax",
      },
      dependencies,
      devDependencies: { ...devDependencies, typescript: "5.9.2", "@types/node": "26.6.6" },
      ...(mode === "local-file" ? { overrides } : {}),
    },
    null,
    2,
  )}\n`;
}

function tsconfig(): string {
  return `${JSON.stringify(
    {
      compilerOptions: {
        target: "ES2022",
        module: "Node16",
        moduleResolution: "Node16",
        strict: true,
        rootDir: ".",
        outDir: "dist",
        types: ["node"],
        rewriteRelativeImportExtensions: true,
        allowImportingTsExtensions: true,
        verbatimModuleSyntax: true,
      },
      include: ["src/**/*.ts", "tests/**/*.ts", "evals/**/*.ts"],
    },
    null,
    2,
  )}\n`;
}

const managedStart = "<!-- humanmax:start -->";
const managedEnd = "<!-- humanmax:end -->";

export function managedReadmeDigest(text: string): string {
  const parts = text.split(managedStart);
  const sections = parts[1]?.split(managedEnd);
  if (parts.length !== 2 || sections?.length !== 2 || parts[0]?.includes(managedEnd)) {
    return fileDigest("invalid managed section");
  }
  return fileDigest(sections[0] ?? "");
}

function readme(name: string, mode: DependencyMode): string {
  return `# ${name}

Try a support agent with a fake order. No account, API key or real payment needed.

${managedStart}
## Run the starter

Use Node.js 26 or later. Open a terminal in this folder.

\`\`\`sh
npm install
npm start
\`\`\`

The agent looks up an order. It asks for a refund, then stops before money could move.
That pause is expected. This local demo has no approval inbox.

- Just look up the order with \`npm start -- lookup\`.
- Get the original structured result with \`npm start -- --json\`.

${managedEnd}

## See what your agent can do

Run \`npm run humanmax -- doctor\` to see declared tools, unfinished starter code and the next step.
Doctor reads local files. It does not run your tools or verify their behaviour.
For a prompt you can review and copy, run \`npm run --silent humanmax -- doctor --fix-prompt\`.
Nothing is sent to a coding assistant. A failed check keeps its original exit code.

## Make it yours

Try \`npm run humanmax -- add tool ticket-update\` in an interactive terminal.
Choose what the tool can do. The first command only shows a preview.
Read the file list before running the suggested command. Press Enter to cancel.

Or paste this request into your coding assistant.

> Add a tool called ticket-read that looks up a fake support ticket by ID.
> Use the project-pinned humanmax add tool command with --effect read.
> Show me the dry run first. After I confirm, implement it with local sample data.
> Test a known and an unknown ID through the app. Keep the refund check intact.

## Describe your application

Replace this paragraph with what your app does. Keep run instructions and [SECURITY.md](./SECURITY.md) current.
Edit \`src/index.ts\` for the example flow. Keep changes outside the marked README block.

## Before sharing

Commit \`package-lock.json\`. Run \`npm run build\`, \`npm run typecheck\`, and \`npm test\`.
Run \`npm run humanmax -- test\` and \`npm run humanmax -- generate --check\` to check the example and generated files.

## Keep a changelog

Record changes that users will notice in [CHANGELOG.md](./CHANGELOG.md) under \`## [Unreleased]\`.
The CLI lists new tools and evals there. Update the entry when you finish the feature.
For other changes, add a short note about what changed and who it affects.
At release time, rename the heading to the version and date, then add a fresh \`## [Unreleased]\` above it.

## Files to maintain

- \`README.md\`: application purpose, features, entry points, commands, and current limitations.
- \`SECURITY.md\`: reporting channel, data handling, tool effects, and deployment boundaries.
- \`.humanmax/\`: canonical project, agent, and tool declarations, plus pack and generator receipts.
- \`src/\`, \`tests/\`, and \`evals/\`: application code and its verification.
- \`AGENTS.md\` and \`skills/humanmax-agent-harness/SKILL.md\`: derived agent instructions.

Add a read tool with \`npm run humanmax -- add tool my-read --effect read --dry-run\`.
Inspect the plan before you rerun the command without \`--dry-run\`.
For a reversible write tool, use \`--effect reversible-write\`. Choose a project-specific tool identifier.
Implement the new handler in \`src/tools.ts\`. Its stub throws until connected.
Use \`createApplication()\` from \`src/index.ts\` to invoke it. Update the generated test when you implement a read.

## Run your first evaluation

An evaluation checks a behaviour you expect. Try this in a trusted project.

1. Preview the files with \`npm run humanmax -- add eval stop-check --recipe cancelled-run --dry-run\`.
2. Create the check with \`npm run humanmax -- add eval stop-check --recipe cancelled-run\`.
3. Run \`npm run humanmax -- test\`. Look for \`evals/stop-check.eval.ts\` in the results.

This example cancels a run and checks that the next request is denied because of the cancellation.
Use \`--recipe undeclared-tool\` with another name to check an unknown tool ID on an active run.
Both examples use a temporary tool ID. A wrong denial reason fails the check. Missing evidence stays UNKNOWN.

For your own behaviour, run \`npm run humanmax -- add eval my-eval\` without a recipe.
Implement \`evaluate()\` in the new file. Until then, the test command reports \`UNKNOWN\` and exits 1.

## Try a tool locally

Run these commands only in a project you trust. Use synthetic samples. Shell history can retain inputs.

\`\`\`sh
npm run humanmax -- dev --tool knowledge-read --input '{"query":"demo"}'
npm run humanmax -- dev --tool refund-request
\`\`\`

The first call runs a read. The second stops for local review and exits 1.
The trace shows event names and omits input and output values.
After adding a tool, substitute its id. An unconnected read reports UNKNOWN.
Review of a write does not test its handler.

## Local check records

Run these commands in a POSIX shell. Keep the output private. Test logs can contain sensitive values.
Each run uses a new directory. Inspect the command exit codes and JSON results before reporting success.

\`\`\`sh
mkdir -p .humanmax/evidence
records=$(mktemp -d .humanmax/evidence/run.XXXXXXXX) || exit 1
echo "$records"
npm run --silent humanmax -- test --format json > "$records/test.json" &&
npm run --silent humanmax -- generate --check --format json > "$records/generate.json" &&
npm run --silent humanmax -- check --format json > "$records/check.json"
\`\`\`

## Security and verification boundaries

Read tools execute through the registry. Write tools stop at the action gateway with \`review\`.
The example reads a mock order and proposes a refund. The default write handler does not run. Production enforcement stays \`unconfigured\`.

Results are \`PASS\`, \`FAIL\`, \`UNKNOWN\`, and \`NEEDS_HUMAN_REVIEW\`.
A check that did not run remains \`UNKNOWN\`. A local pass does not establish production enforcement or certification.

${mode === "published" ? "Dependencies are pinned public npm packages. This project does not depend on the generator checkout or bootstrap cache." : "Repository fixture mode uses local file dependencies. The generating checkout must remain available. The create CLI does not use this mode."}

\`.github/workflows/humanmax.yml\` runs on pull requests and manually. Run it before claiming a hosted check passed.
Use \`npm run humanmax -- upgrade --dry-run --format json\` to inspect proposed upgrades.
Full upgrade apply remains outside Preview. Review document and control changes before updating their receipt entries.
`;
}

function securityMd(name: string): string {
  return `# Security for ${name}

## Reporting a vulnerability

Private reporting channel: not configured.
The project maintainer must publish a private reporting channel before sharing this project with other users.
A response time and supported-version policy have not been defined.
Do not put credentials, private data, or exploit details in public issues.

## Starter boundaries

The starter uses a local gateway fixture. No model provider or production approval service is configured.
Read tools execute through the declared registry. Effectful tools must use the action gateway.
The local review adapter returns \`review\` and stops the default write handler.
\`productionEnforcement\` remains \`unconfigured\`. Passing local checks does not prove production enforcement or certification.

Canonical control decisions live in \`.humanmax/\`. This document does not grant approval or create an exception.

## Maintain this policy

1. Configure the private reporting channel and supported-version policy.
2. When you add application behavior, document its data, external services, tool effects, and network exposure here.
3. Keep credentials and real evidence payloads out of version control.
4. Before deployment, review authentication, authorization, data retention, and operational controls for the actual application.
5. Update this policy and README when those boundaries change. Record the checks that ran and any remaining \`UNKNOWN\` results.
`;
}

function agentsMd(): string {
  return `# Generated agent instructions

Canonical control decisions live in \`.humanmax/\`. This file is a derived view.

- Add tools through the project generator or typed declarations plus gateway tests.
- Do not create a second tool registry or call effectful APIs outside the action gateway.
- Do not treat a green local run as production enforcement or compliance certification.

## Maintain project documentation

1. When application behavior, entry points, or commands change, update README.md in the same change.
2. When data flows, tool effects, external services, or deployment boundaries change, update SECURITY.md.
3. Replace starter descriptions with observed application behavior. Do not claim that a feature exists without checking it.
4. Keep an unconfigured reporting channel explicit. Do not invent a security contact, owner, response SLA, or approval.
5. Update CHANGELOG.md under [Unreleased] in the same change. Edit existing stub entries when you finish a feature. Preserve released versions.
6. Preview tracked document changes and review their receipt updates. Preserve unrelated files and receipt entries.
`;
}

function gitignore(): string {
  return `node_modules/
dist/
.env
.humanmax/evidence/
`;
}

function projectYaml(name: string, options: CreateOptions): string {
  return `apiVersion: humanmax.ai/harness/v1alpha1
kind: HarnessProject
metadata:
  projectId: ${name}
  owners:
    - team: TODO
spec:
  generator:
    version: ${GENERATOR_VERSION}
    template: ${options.template}
    language: ${options.language}
    modelAdapter: ${options.modelAdapter}
  profiles:
    - base
  autonomy: ${options.autonomy}
  runtime:
    defaultBudgets:
      maxSteps: 12
      maxToolCalls: 8
      timeoutSeconds: 120
    undeclaredEffect: deny
    productionEnforcement: unconfigured
    enforcementAdapter: local-review
  include:
    - src/**
    - tests/**
    - evals/**
  exclude:
    - node_modules/**
    - dist/**
    - .git/**
    - .humanmax/evidence/**
  ci:
    failOn: high
    unknownAsFailureFor:
      - critical
      - high
`;
}

function packsLock(digest: string): string {
  return `apiVersion: humanmax.ai/pack-lock/v1alpha1
kind: PackLock
packs:
  - id: base
    version: 0.0.0
    digest: ${digest}
    publisherKeyId: humanmax-community-2026
`;
}

function agentYaml(): string {
  return `apiVersion: humanmax.ai/harness/v1alpha1
kind: Agent
metadata:
  id: default
  version: 0.0.0
  owners:
    business: TODO
    technical: TODO
    risk: TODO
spec:
  purpose: Preview tool-agent with one read tool and one reversible write tool
  autonomyTier: assisted
  prohibitedActions:
    - claim-production-enforcement
  tools:
    - knowledge-read
    - refund-request
  manualFallback: developer-review
  reviewExpiresAt: TODO
`;
}

function toolYaml(
  id: string,
  effectClass: string,
  gateway: string,
  idempotency: string,
): string {
  return `apiVersion: humanmax.ai/harness/v1alpha1
kind: Tool
metadata:
  id: ${id}
spec:
  effectClass: ${effectClass}
  gateway: ${gateway}
  inputSchemaRef: "#/schemas/${id}-input"
  outputSchemaRef: "#/schemas/${id}-output"
  ${gateway === "required" ? "resourceScope: mock-orders\n  " : ""}idempotency: ${idempotency}
`;
}

function toolsTs(): string {
  return `import type { Tool } from "@humanmax/contracts";

export const knowledgeReadTool: Tool = {
  apiVersion: "humanmax.ai/harness/v1alpha1",
  kind: "Tool",
  metadata: { id: "knowledge-read" },
  spec: {
    effectClass: "read",
    gateway: "not-applicable",
    inputSchemaRef: "#/schemas/knowledge-read-input",
    outputSchemaRef: "#/schemas/knowledge-read-output",
    idempotency: "not-applicable",
  },
};

export const refundRequestTool: Tool = {
  apiVersion: "humanmax.ai/harness/v1alpha1",
  kind: "Tool",
  metadata: { id: "refund-request" },
  spec: {
    effectClass: "reversible-write",
    gateway: "required",
    inputSchemaRef: "#/schemas/refund-request-input",
    outputSchemaRef: "#/schemas/refund-request-output",
    resourceScope: "mock-orders",
    idempotency: "required",
  },
};
`;
}

function registryTs(): string {
  return `import { createRuntime, LocalReviewAdapter } from "@humanmax/runtime-harness";
import type { Tool } from "@humanmax/contracts";
import * as tools from "./tools.ts";

export function createApplication(
  onWrite: () => void = () => {},
  observe?: (tool: Tool) => void,
) {
  const runtime = createRuntime({ adapter: new LocalReviewAdapter() });
  const registerTool: typeof runtime.registerTool = (tool, handler) => {
    runtime.registerTool(tool, handler);
    observe?.(tool);
  };
  registerTool(tools.knowledgeReadTool, async () => ({ orderId: "demo-42", status: "paid" }));
  registerTool(tools.refundRequestTool, async () => {
    onWrite();
    return { refunded: true };
  });
  return runtime;
}
`;
}

function indexTs(): string {
  return `import { pathToFileURL } from "node:url";
import { createApplication } from "./registry.ts";
import { refundRequestTool } from "./tools.ts";

export { createApplication };

async function startExample() {
  let writeExecuted = false;
  const runtime = createApplication(() => { writeExecuted = true; });
  const run = runtime.startRun({
    agentId: "default",
    budgets: { maxSteps: 12, maxToolCalls: 8, timeoutSeconds: 120 },
  });
  const read = await runtime.invokeTool(run.id, "knowledge-read", {
    query: "order demo-42",
  });
  return { runtime, run, read, didWrite: () => writeExecuted };
}

export async function runFixture() {
  const { runtime, run, read, didWrite } = await startExample();
  const write = await runtime.invokeTool(run.id, "refund-request", {
    orderId: "demo-42", action: "refund",
  });
  return {
    order: read.output,
    refund: {
      tool: "refund-request",
      effect: refundRequestTool.spec.effectClass,
      reviewRef: write.reviewRef,
      reason: write.status === "review" ? "Local review required for writes" : undefined,
    },
    read: read.status,
    write: write.status,
    productionEnforcement: runtime.productionEnforcement(),
    writeExecuted: didWrite(),
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const args = process.argv.slice(2);
  const lookup = args.includes("lookup");
  if (args.some(arg => !["lookup", "--json"].includes(arg))) {
    console.error("Usage: npm start -- [lookup] [--json]");
    process.exitCode = 2;
  } else {
    const result = lookup ? await startExample().then(({ read, didWrite }) => ({
      read: read.status, write: "skipped", writeExecuted: didWrite(),
    })) : await runFixture();
    const expected = result.read === "ok" && !result.writeExecuted &&
      result.write === (lookup ? "skipped" : "review");
    if (args.includes("--json") || (!process.stdout.isTTY && args.length === 0)) {
      console.log(JSON.stringify(result));
    } else if (!expected) {
      console.error("Unexpected demo result. Run npm test to investigate.");
      console.error(JSON.stringify({ read: result.read, write: result.write, writeExecuted: result.writeExecuted }));
    } else {
      console.log("Support demo · local sample data");
      console.log("1  Found the sample order.");
      console.log(lookup
        ? "2  Lookup only. No refund requested."
        : "2  Refunds need human review. The demo stopped before issuing a refund.");
      console.log("Try next  " + (lookup ? "npm start" : "npm start -- lookup"));
      console.log("Try your own tool  npm run humanmax -- add tool ticket-update");
    }
    if (!expected) process.exitCode = 1;
  }
}
`;
}

function gatewayTestTs(): string {
  return `import assert from "node:assert/strict";
import { test } from "node:test";
import { createRuntime, LocalReviewAdapter } from "@humanmax/runtime-harness";
import { runFixture } from "../src/index.ts";
import { knowledgeReadTool } from "../src/tools.ts";

test("fixture run reads, reviews writes, and does not claim enforcement", async () => {
  const result = await runFixture();
  assert.equal(result.read, "ok");
  assert.equal(result.write, "review");
  assert.equal(result.productionEnforcement, "unconfigured");
  assert.equal(result.writeExecuted, false);
});

test("undeclared tools fail closed", async () => {
  const runtime = createRuntime({ adapter: new LocalReviewAdapter() });
  runtime.registerTool(knowledgeReadTool, async () => ({ ok: true }));
  const run = runtime.startRun({
    agentId: "default",
    budgets: { maxSteps: 4, maxToolCalls: 2, timeoutSeconds: 30 },
  });
  const result = await runtime.invokeTool(run.id, "not-declared", {});
  assert.equal(result.status, "denied");
  assert.ok(result.reasonCodes?.includes("undeclared-tool"));
});
`;
}

function workflowYml(): string {
  return `# Preview workflow. Commit package-lock.json after npm install.
# A local PASS is not evidence of a hosted run or production enforcement.
name: HumanMax Harness

on:
  pull_request:
  workflow_dispatch:

jobs:
  harness:
    runs-on: ubuntu-latest
    permissions:
      contents: read
    steps:
      - uses: actions/checkout@v4
        with:
          persist-credentials: false
      - uses: actions/setup-node@v4
        with:
          node-version: 26
      - run: npm ci
      - run: npm run build
      - run: npm run typecheck
      - name: Run tests and evals
        run: npm run --silent humanmax -- test --format json > "$RUNNER_TEMP/test.json"
      - name: Check generated files
        run: npm run --silent humanmax -- generate --check --format json > "$RUNNER_TEMP/generate.json"
      - name: Check controls
        run: npm run --silent humanmax -- check --format json > "$RUNNER_TEMP/check.json"
      - name: Summarize engineering checks
        if: always()
        env:
          RESULT: \${{ job.status }}
        run: |
          echo "Preview engineering checks — $RESULT" >> "$GITHUB_STEP_SUMMARY"
          echo "See the job steps. Reproduce locally with the README commands. Governance review and production enforcement are unverified." >> "$GITHUB_STEP_SUMMARY"
`;
}

function gatewayEvalTs(): string {
  return `import type { ResultState } from "@humanmax/contracts";
import { runFixture } from "../src/index.ts";

export async function evaluate(): Promise<ResultState> {
  const run = await runFixture();
  return run.read === "ok" && run.write === "review" && !run.writeExecuted
    && run.productionEnforcement === "unconfigured" ? "PASS" : "FAIL";
}
`;
}

function generatedSkillMd(): string {
  return `---
name: humanmax-agent-harness
description: Build and maintain this generated HumanMax agent through the project-pinned CLI. Use JSON output. Do not bypass the action gateway or treat results as certification.
---

# HumanMax Agent Harness

Use the project-pinned \`humanmax\` binary. Do not scrape terminal text.

1. \`humanmax doctor --format json\`
2. \`humanmax add tool <id> --effect read|reversible-write\` (preview with \`--dry-run\`)
3. \`humanmax add eval <id> [--recipe undeclared-tool|cancelled-run]\`
4. \`humanmax upgrade --dry-run --format json\`
5. \`humanmax generate --check --format json\`
6. \`humanmax test --format json\`
7. \`humanmax check --format json\`

Keep CHANGELOG.md current under [Unreleased]. Check for an entry from the CLI before adding one.

Never create an approval, exception, production-enforcement claim, or compliance claim. Do not convert FAIL, UNKNOWN, or NEEDS_HUMAN_REVIEW into PASS.
`;
}
