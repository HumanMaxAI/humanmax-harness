#!/usr/bin/env node
import { createInterface } from "node:readline/promises";
import type { EffectClass } from "@humanmax/contracts";
import { runCli } from "./index.ts";

const choices: EffectClass[] = ["read", "compute", "reversible-write", "irreversible-write"];

async function guide(args: string[]): Promise<string[] | undefined> {
  if (!process.stdin.isTTY || !process.stdout.isTTY || args[0] !== "add" || args[1] !== "tool" ||
      !/^[a-z][a-z0-9-]*$/.test(args[2] ?? "") ||
      !args.slice(3).every(arg => arg === "--dry-run")) return args;

  const prompt = createInterface({ input: process.stdin, output: process.stdout });
  try {
    const question = `What will this tool do? If more than one fits, choose the highest number.
  1  Look up information without changing it
  2  Calculate or format a value locally
  3  Make a change you can undo, like editing a draft
  4  Take an action you cannot undo, like sending an email

Preview only. Press Enter to cancel. [1-4] `;
    let answer = (await prompt.question(question)).trim();
    while (answer && !/^[1-4]$/.test(answer)) {
      answer = (await prompt.question("Choose 1–4 or press Enter to cancel. ")).trim();
    }
    if (!answer) {
      console.log("Cancelled. No files changed.");
      return;
    }
    if (!args.includes("--dry-run")) args.push("--dry-run");
    return [...args, "--effect", choices[Number(answer) - 1]!];
  } finally {
    prompt.close();
  }
}

const args = await guide(process.argv.slice(2));
if (args) {
  process.exitCode = await runCli(args, {
    cwd: process.cwd(),
    stdout: process.stdout,
    stderr: process.stderr,
  });
}
