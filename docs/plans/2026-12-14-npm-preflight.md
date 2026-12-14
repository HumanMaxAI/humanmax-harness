# Release preflight plan

1. Add regression cases for npm 12 JSON and malformed versions in scripts/publish-workspaces.test.mjs.
2. Request JSON in scripts/publish-workspaces.mjs. Accept the npm 11 and 12 workspace shapes. Keep the existing version checks and preflight order.
3. Compare both dry runs. Run workspace build, typecheck, tests and scaffold checks. Record the result under docs/reviews. Do not publish.
