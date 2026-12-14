# `create-humanmax-agent`

Bootstrap package for `npm create humanmax-agent`. Delegates generation to `@humanmax/project-generator`.

```bash
npx create-humanmax-agent my-agent --defaults
npx create-humanmax-agent my-agent --defaults --dry-run
```

Preview writes TypeScript `tool-agent` + `base` only. Non-empty destinations require `--apply`. Passing the generated tests is not production enforcement.

Use Node.js 26 or later. From the new project directory, run `npm install`, then `npm start`. The local example looks up a sample order and stops before issuing a refund.

Run `npm run humanmax -- doctor` to see tool declarations and next steps. Run `npm run --silent humanmax -- doctor --fix-prompt` for a prompt you can review before sharing with a coding assistant.
