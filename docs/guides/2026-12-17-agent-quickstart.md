# Start a HumanMax project with Claude Code or Codex

Open the parent folder for your new project. **Change the first line and paste the entire block into Claude Code or Codex.** Describe what a person should be able to do. The assistant will choose the tools and explain what each one can do.

Try the first line as written for a read-only example. Use sample data. Leave out credentials.

```text
My idea is a shop assistant that checks stock by product code. SKU-42 has three units. Customers can only check availability.

Build and test a working local TypeScript project with HumanMax Agent Harness Preview 0.3.1. Use my idea throughout. Explain the result in plain English.

1. Identify who uses the app, what they can do and which data they need. Choose the fewest tools that support that workflow. For each tool, state its input, result, possible harm and safeguard. Ask a short question only if an ambiguity affects access or side effects. Otherwise state your assumptions and proceed.

2. Check node --version and npm --version. Use Node.js 26 or later. Run npx --yes create-humanmax-agent@0.3.1 my-agent --defaults in the parent folder. If my-agent exists, use a new folder name. Never overwrite an existing project. Enter the new folder, read AGENTS.md, README.md and skills/humanmax-agent-harness/SKILL.md, then run npm install.

3. Use local sample data only. Validate inputs and return only the fields the user needs. Grant read access only for lookups. Never add a write to a read-only app. For a requested reversible change, require the gateway, a narrow resource scope and idempotency. Keep local review enabled. For irreversible or unsupported actions, show a draft or block the action and explain the limit. Never label a write as a read or assume it can be undone. Do not connect live services, send messages, deploy or publish.

4. For each required tool, replace TOOL_ID and EFFECT below. Use read or reversible-write as appropriate.
   npm run --silent humanmax -- add tool TOOL_ID --effect EFFECT --dry-run --format json
   Inspect the planned files. If they match, repeat without --dry-run.

5. Preview 0.3.1 has no remove-tool command. For this fresh scaffold only, verify file digests against .humanmax/generator.lock after all tool additions and before manual edits. Stop on unexpected drift. Prepare the following changes in a temporary copy.

Implement the handlers in src/tools.ts. Use the single createApplication() registry and runtime.invokeTool() in src/index.ts. Keep runFixture() and the CLI entry point working. Make npm start and npm start -- --json demonstrate my workflow.

Replace the starter example completely. Remove unrelated knowledge-read and refund-request registrations, declarations, .humanmax/tools YAML files and default agent permissions. Set the agent purpose to my workflow. Keep .humanmax/ YAML authoritative. Preserve the registry helper, gateway, budgets, denial of undeclared tools and unconfigured production enforcement. Replace starter output, README examples and Unreleased entries with project-specific ones. Adapt the starter tests and evals to my workflow in the same diff. Update SECURITY.md for actual data and effects. Preserve released history.

6. Review the replacement diff. Remove receipts only for deleted starter tools. For reviewed changed files, preserve ownership classes and update their digest using sha256: plus the SHA-256 hex of the exact file bytes. Keep both README markers. Its managedDigest covers only the exact text between <!-- humanmax:start --> and <!-- humanmax:end --> including whitespace. Preserve all other entries, packs and dependency locks. Apply only the reviewed changes. Never refresh digests to silence a failure.

7. Before running each scenario, record the expected result and handler call count. Count actual calls in local tests. Test successful and invalid input, missing data and a forbidden action through the application. For a read-only app, prove an undeclared change returns denied. For each reversible write, prove the result is review and the handler never runs. Repeat each blocked request in the same run with enough budget for both attempts. Verify the same status and reason or a review reference on each attempt. Assert zero calls to the blocked handler after each attempt. Keep these checks in tests and relevant evals. Search project files, including .humanmax, for unrelated starter examples. Confirm the registered tools and agent permissions match my request.

8. Run npm run build, npm run typecheck, npm test and npm start -- --json. Then run:
   npm run --silent humanmax -- doctor --format json
   npm run --silent humanmax -- test --format json
   npm run --silent humanmax -- generate --check --format json
   npm run --silent humanmax -- check --format json

Fix problems in your changes and rerun the checks. Never invent owners or approvals. Preserve FAIL, UNKNOWN and NEEDS_HUMAN_REVIEW. Show the folder path, how to run the app, actual sample output, allowed and blocked actions, test results and remaining limits. For each scenario, show expected and observed results and call counts. Mark missing evidence UNKNOWN. Do not include payloads or secrets in the scenario report.
```

## Try another idea

Replace only the first line. Include any limits that matter to you.

- **Bookings** — My class assistant shows available places and proposes a temporary seat hold that staff can release. Use SG-101 with two places left. Staff must review each hold.
- **Email** — My assistant drafts a reply to a sample enquiry. Show the draft to me. Never send email or access my inbox.

## Check the result

The assistant needs terminal and file access. npm needs internet access to install packages. The demo needs no model API key.

1. Open the new folder and run `npm start -- --json`. For the shop example, expect three units for `SKU-42`.
2. Run `npm run humanmax -- doctor`. The shop should have only a stock lookup. Check for extra permissions. Owner and review date reminders can remain.
3. Run `npm run humanmax -- test`. The shop must deny an inventory update. For the booking example, a hold must stop at `review` before the handler runs.
4. If a check fails, run `npm run --silent humanmax -- doctor --fix-prompt`. Review the prompt before sharing it.

The published generator prints a support example during setup. The assistant replaces it in your project. Local review does not grant approval or configure production enforcement.
