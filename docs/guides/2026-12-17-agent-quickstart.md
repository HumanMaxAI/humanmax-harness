# Start a HumanMax project with Claude Code or Codex

Open the parent folder where you want your project. **Copy the entire block into Claude Code or Codex.** It works as written. To build your own idea, change only the first line. Use sample data and leave out credentials.

```text
My idea is a support assistant that looks up a ticket by ID. Use T-101 as a sample open ticket.

Build a working local TypeScript demo with HumanMax Agent Harness Preview 0.3.1. Create the files, run the demo and test it. Use plain English when you explain the result.

1. Check node --version and npm --version. Use Node.js 26 or later. Work in a new subfolder called my-agent. If it exists, choose an unused name and tell me. Never use --apply or overwrite an existing project.

2. From the parent folder run npx --yes create-humanmax-agent@0.3.1 my-agent --defaults with the chosen folder name. Work inside that folder from now on. Read AGENTS.md, README.md and skills/humanmax-agent-harness/SKILL.md. Keep .humanmax/ YAML as the source of truth. Run npm install and npm start.

3. Build one useful lookup for my idea using local sample data. For the ticket example, preview the change with this command.
   npm run --silent humanmax -- add tool ticket-read --effect read --dry-run --format json
   Inspect the planned files. If they match the task, repeat without --dry-run. Adapt the tool ID to my idea. If my idea involves sending or changing data, start by looking up the information needed for that action. Never label a write as a read.

4. Implement the handler in src/tools.ts. Call it from src/index.ts through createApplication() and runtime.invokeTool(). Show the sample result with npm start -- --json. Keep the existing refund review demo and its tests working. Do not edit the generated registry by hand. Replace the stub test with tests for a known ID and a missing ID through the same application. Use no live services, secrets or real writes. Do not deploy or publish.

5. Update README.md outside the managed block and replace the stub entry in CHANGELOG.md. Keep this demo within the existing SECURITY.md boundaries. If they must change, show the proposed diff for review first. Run npm run build, npm run typecheck and npm start -- --json. Then run each of these project commands:
   npm run --silent humanmax -- doctor --format json
   npm run --silent humanmax -- test --format json
   npm run --silent humanmax -- generate --check --format json
   npm run --silent humanmax -- check --format json

6. Fix problems in your changes and rerun the checks. Preserve the gateway, tests and lock files. Never invent owners or approvals. Report FAIL, UNKNOWN and NEEDS_HUMAN_REVIEW accurately. Show me the project path, the command to run it again, the actual sample result, any remaining issues and one useful next step.
```

## What to expect

The assistant needs terminal and file access. npm needs internet access to install packages. The demo uses local sample data and requires no model API key.

For the default idea, look for all three outcomes.

- The output includes ticket `T-101` with status `open`. The starter's order alone does not demonstrate your new feature.
- The mock refund returns `write: "review"` and `writeExecuted: false`. No refund runs.
- The tests cover both the known ticket and a missing ticket. Doctor can still remind you to supply owners and a review date.

## Change the first line

- **Retail** — My idea is a shop assistant that checks stock by product code. Use SKU-42 with three units available.
- **Bookings** — My idea is a class assistant that checks available places by class ID. Use SG-101 with two places left.

## Check the project yourself

1. Open the folder the assistant created.
2. Run `npm start -- --json` to see the result again.
3. Run `npm run humanmax -- test` to see each test result.
4. If a check fails, run `npm run --silent humanmax -- doctor --fix-prompt`. Review the prompt before sharing it with your assistant.

This starter demonstrates a local tool call. It does not connect a live model or configure production enforcement.
