# Preview ownership and application registration

The 13 December product review found false drift reports and detached tool tests.

1. Update packages/core/src/evaluate.ts and project-generator/src/{generate,snapshot}.ts. Keep full receipts for upgrades. Check managed README text and required files. Keep pack and dependency checks strict.
2. Update project-generator/src/add.ts and cli/src/index.ts. Generate one registration function. Reject modified generated registrations before adding tools. Exercise the real application with mock orders and refund review. Enable pull request checks.
3. Update generator snapshots, install tests and CLI regressions. Run npm run build, npm run typecheck and npm test. Verify editable text, registration drift and pack failures. Local tests cannot establish hosted CI or production enforcement.

Do not migrate older projects automatically. Keep governance readiness and evidence export separate from this engineering check.
