#!/usr/bin/env node
import { createInterface } from "node:readline/promises";
import type { EffectClass } from "@humanmax/contracts";
import { runCli } from "./index.ts";

const choices: EffectClass[] = ["read", "compute", "reversible-write", "irreversible-write"];

async function guide(args: string[]): Promise<string[] | undefined> {
  if (!process.stdin.isTTY || !process.stdout.isTTY || args[0] !== "add" || args[1] !== "tool" ||
      !/^[a-z][a-z0-9-]*$/.test(args[2] ?? "") ||
      !args.slice(3).every(arg => arg === "--dry-run" || arg === "--zh")) return args;

  const zh = args.includes("--zh") || /^zh/i.test(process.env.LC_ALL || process.env.LANG || "");
  const prompt = createInterface({ input: process.stdin, output: process.stdout });
  try {
    const question = zh ? `这个工具能做什么？如果有多种用途，选影响最大的一项。
  1  查询信息，例如查看订单
  2  在本地计算或整理内容
  3  做可以撤销的修改，例如编辑草稿
  4  做无法撤销的操作，例如发送邮件

只预览，不写文件。输入 1–4，直接回车取消。` : `What will this tool do? Pick the strongest action it can take.
  1  Look up information without changing it
  2  Calculate or format a value locally
  3  Make a change you can undo, like editing a draft
  4  Take an action you cannot undo, like sending an email

Preview only. Press Enter to cancel. [1-4] `;
    let answer = (await prompt.question(question)).trim();
    while (answer && !/^[1-4]$/.test(answer)) {
      answer = (await prompt.question(zh ? "请输入 1–4，或回车取消。" : "Choose 1–4 or press Enter to cancel. ")).trim();
    }
    if (!answer) {
      console.log(zh ? "已取消，文件没有变化。" : "Cancelled. No files changed.");
      return;
    }
    if (!args.includes("--dry-run")) args.push("--dry-run");
    if (zh && !args.includes("--zh")) args.push("--zh");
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
