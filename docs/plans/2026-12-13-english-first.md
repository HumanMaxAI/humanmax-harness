# English first for Singapore developers

The user wants a single English onboarding experience for new developers in Singapore.

1. Remove locale selection from packages/cli/src/{args,cli,index}.ts and packages/create-humanmax-agent/src/cli.ts. Keep guided previews and explicit script arguments.
2. Update packages/project-generator/src/generate.ts, tests and snapshots. Keep lookup and JSON modes. Use plain English for next steps.
3. Check both prompts in a non-English locale. Run build, typecheck, tests and scaffold verification. Do not alter existing customer projects.
