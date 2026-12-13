# Project changelog

1. Generate user-owned CHANGELOG.md and maintenance instructions in packages/project-generator/src/generate.ts. Preserve existing logs on create. Allow manual edits in packages/core/src/evaluate.ts while retaining missing-file checks.
2. In project-generator/src/add.ts and cli/src/index.ts include unreleased entries in tool and eval plans only for opted-in projects. Check paths before writes. Never refresh unrelated receipts.
3. Test snapshots, release history, previews, missing or unsafe files, manual edits and the installed CLI. Run build, typecheck, npm test and scaffold verification.
