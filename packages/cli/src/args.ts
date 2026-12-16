import { EFFECT_CLASSES, PREVIEW_CLI_COMMANDS, type EffectClass } from "@humanmax/contracts";
import { EVAL_RECIPES, type EvalRecipe } from "@humanmax/project-generator";
import { usageError } from "./errors.ts";

export const OUTPUT_FORMATS = ["terminal", "json", "sarif"] as const;
export type OutputFormat = (typeof OUTPUT_FORMATS)[number];
export const SARIF_COMMANDS = ["check", "generate"] as const;

export type Arguments = {
  command: string;
  rest: string[];
  flags: Set<string>;
  format: OutputFormat;
  effect?: EffectClass;
  recipe?: EvalRecipe;
  trial?: { id: string; input: unknown };
};

export function parseArgs(argv: string[]): Arguments {
  const flags = new Set<string>();
  const values = new Map<string, string>();
  const positionals: string[] = [];
  const booleans = ["--help", "--version", "--check", "--dry-run", "--apply", "--fix-prompt"];
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]!;
    if (!arg.startsWith("-")) {
      positionals.push(arg);
      continue;
    }
    const [raw, ...parts] = arg.split("=");
    const name = raw === "-h" ? "--help" : raw === "-v" ? "--version" : raw!;
    if (!booleans.includes(name) && !["--format", "--effect", "--tool", "--input", "--recipe"].includes(name)) {
      throw usageError(`Unknown option: ${name}`);
    }
    if (flags.has(name)) throw usageError(`Duplicate option: ${name}`);
    flags.add(name);
    if (booleans.includes(name)) {
      if (parts.length) throw usageError(`${name} takes no value`);
      continue;
    }
    const value = parts.length ? parts.join("=") : argv[++i];
    if (!value || value.startsWith("-")) throw usageError(`${name} requires a value`);
    values.set(name, value);
  }
  const command = positionals[0] ?? "";
  if (command && !(PREVIEW_CLI_COMMANDS as readonly string[]).includes(command)) {
    throw usageError(`Unknown command: ${command}`);
  }
  const format = values.get("--format") ?? "terminal";
  if (!(OUTPUT_FORMATS as readonly string[]).includes(format)) {
    throw usageError(`--format requires one of: ${OUTPUT_FORMATS.join(", ")}`);
  }
  const result: Arguments = { command, rest: positionals.slice(1), flags, format: format as OutputFormat };
  if (flags.has("--help") || flags.has("--version")) return result;
  if (!command) throw usageError("Usage: humanmax <command>; use --help for Preview commands.");
  const allowed = new Set(["--format"]);
  if (command === "doctor") allowed.add("--fix-prompt");
  if (command === "dev") {
    allowed.add("--tool");
    allowed.add("--input");
    const id = values.get("--tool");
    if (!id && flags.has("--input")) throw usageError("--input requires --tool");
    if (id) {
      if (!/^[a-z][a-z0-9-]*$/.test(id)) throw usageError("Invalid tool identifier");
      const text = values.get("--input") ?? "{}";
      if (Buffer.byteLength(text) > 16384) throw usageError("Sample input exceeds 16 KiB");
      try {
        result.trial = { id, input: JSON.parse(text) };
      } catch {
        throw usageError("--input requires valid JSON. Use synthetic data only.");
      }
    }
  }
  if (command === "generate") allowed.add("--check");
  if (command === "upgrade" || command === "add") allowed.add("--dry-run");
  if (command === "add") {
    allowed.add("--apply");
    if (result.rest[0] === "eval") {
      allowed.add("--recipe");
      const recipe = values.get("--recipe");
      if (recipe !== undefined) {
        result.recipe = EVAL_RECIPES.find(name => name === recipe);
        if (!result.recipe) throw usageError(`Choose a recipe from ${EVAL_RECIPES.join(", ")}`);
      }
    }
    if (result.rest[0] === "tool") {
      allowed.add("--effect");
    }
  }
  for (const flag of flags) {
    if (!allowed.has(flag)) throw usageError(`${flag} is not supported for ${command}`);
  }
  if (format === "sarif" && !(SARIF_COMMANDS as readonly string[]).includes(command)) {
    throw usageError("--format sarif is only available for check and generate --check");
  }
  if (command === "generate" && !flags.has("--check")) throw usageError("Preview generate only supports --check");
  if (command === "upgrade" && !flags.has("--dry-run")) throw usageError("Preview only supports humanmax upgrade --dry-run");
  if (command !== "add" && result.rest.length) throw usageError(`${command} takes no positional arguments`);
  if (command === "add") {
    const [kind, id] = result.rest;
    if (result.rest.length !== 2 || (kind !== "tool" && kind !== "eval") || !id) {
      throw usageError("Usage: humanmax add tool <id> --effect <class> | humanmax add eval <id>");
    }
    if (!/^[a-z][a-z0-9-]*$/.test(id)) throw usageError(`Invalid identifier: ${id}`);
    if (flags.has("--apply") && flags.has("--dry-run")) throw usageError("--apply and --dry-run cannot be combined");
    if (kind === "tool") {
      const effect = values.get("--effect");
      if (!effect || !(EFFECT_CLASSES as readonly string[]).includes(effect)) {
        throw usageError(`Choose what the tool does. No files changed.
  read                Look up information
  compute             Calculate a value locally
  reversible-write    Edit something you can restore
  irreversible-write  Send a message or make a permanent change
Choose one of the four values above. Example for a lookup only
  npm run humanmax -- add tool ${id} --effect read --dry-run`);
      }
      result.effect = effect as EffectClass;
    }
  }
  return result;
}
