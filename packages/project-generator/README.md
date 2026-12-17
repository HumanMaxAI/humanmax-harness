# `@humanmax/project-generator`

Generate a local TypeScript agent with a sample order lookup and a refund request that stops for review. Use Node.js 26 or later. For the interactive starter, use `create-humanmax-agent`.

The 0.3.1 Preview pins CLI 0.3.1, contracts 0.2.0 and runtime 0.2.0. Commit the generated project's npm lockfile after installation. The generated workflow runs on pull requests and on manual requests.

Run `npm run humanmax -- doctor` in the project to inspect declared tools. The command does not execute handlers. A new tool starts with a stub. Implement it in `src/tools.ts` and update its test. Keep CHANGELOG.md current as features change.

The generator owns the shared registration file. Preview changes with `--dry-run`. Upgrade apply is outside Preview. Older starters need a reviewed migration to the new registry before adding or trying individual tools.

The library's `dependencyMode: "local-file"` option is for repository tests. The bootstrap command uses npm dependencies.
