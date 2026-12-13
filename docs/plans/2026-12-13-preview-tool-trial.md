# Try a tool through the local application

The December product review asks developers to exercise their first tool through the real entry point.

1. Extend packages/cli/src/{args,index,project,fixture,fixture-worker}.ts for dev --tool with optional JSON sample input. Require a declared default-agent tool and intact receipts. Use the existing worker, budgets and application gateway. Report only status and event names. Never treat pending review or missing handlers as PASS.
2. Update packages/create-humanmax-agent/src/cli.ts and project-generator/src/{generate,add}.ts. Show next commands. Distinguish preview and apply. Keep source and input out of terminal previews. Preserve machine output.
3. Exercise the installed CLI and CLI source tests. Check invalid arguments, declaration mismatch, pending writes, missing handlers and private data. Refresh the tree snapshot. Run workspace build, typecheck, tests and scaffold verification.

Local project code runs with developer privileges. Use synthetic samples. No production adapter or hosted release is included.
