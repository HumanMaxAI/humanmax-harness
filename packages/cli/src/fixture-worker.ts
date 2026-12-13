import type { Trial } from "./fixture.ts";
import { readFileSync, writeSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

// A separate result channel keeps project console/stdout output out of CLI JSON.
try {
  const trial = JSON.parse(readFileSync(0, "utf8")) as Trial | null;
  const module = await import(pathToFileURL(join(process.cwd(), "src/index.ts")).href);
  if (trial) {
    const { tool, budgets, input } = trial;
    const id = tool.metadata.id;
    let matches = 0;
    let mismatch = false;
    const runtime = module.createApplication?.(undefined, (registered: Trial["tool"]) => {
      if (registered.metadata.id !== id) return;
      matches++;
      const actual = registered.spec;
      const expected = tool.spec;
      if (actual.effectClass !== expected.effectClass || actual.gateway !== expected.gateway ||
          actual.idempotency !== expected.idempotency || actual.resourceScope !== expected.resourceScope ||
          actual.inputSchemaRef !== expected.inputSchemaRef ||
          actual.outputSchemaRef !== expected.outputSchemaRef) mismatch = true;
    });
    if (!runtime || matches !== 1 || mismatch) {
      writeSync(3, JSON.stringify({ kind: "usage", error: "Cannot verify a unique matching registration. Check src/tools.ts and the generated src/registry.ts." }));
    } else {
      const run = runtime.startRun({ agentId: "default", budgets });
      let status: string;
      try {
        const outcome = await runtime.invokeTool(run.id, id, input);
        status = ["ok", "review", "denied"].includes(outcome.status) ? outcome.status : "unknown";
      } catch (error) {
        status = error instanceof Error && error.message === `Handler not connected: ${id}` ? "unconnected" : "error";
      }
      const allowed = new Set(["tool.invoked", "tool.completed", "tool.review", "tool.denied"]);
      const events: string[] = [];
      for (const event of runtime.events(run.id)) {
        if (event.runId === run.id && event.toolId === id && event.redacted === true && allowed.has(event.type)) {
          events.push(event.type);
        }
      }
      if (status === "ok" && (events[0] !== "tool.invoked" || events.at(-1) !== "tool.completed")) {
        status = "unknown";
      }
      writeSync(3, JSON.stringify({ result: { status, events } }));
    }
  } else if (typeof module.runFixture !== "function") {
    writeSync(3, JSON.stringify({ error: "Generated project does not export runFixture()", kind: "usage" }));
    process.exitCode = 2;
  } else {
    const result: unknown = await module.runFixture();
    writeSync(3, JSON.stringify({ result: result ?? null }));
  }
} catch {
  // Project exception messages may contain inputs, credentials or payloads.
  writeSync(3, JSON.stringify({ error: "Project fixture failed; inspect it locally for details", kind: "internal" }));
  process.exitCode = 4;
}
