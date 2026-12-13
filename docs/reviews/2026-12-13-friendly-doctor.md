# Preview 0.3.0 candidate review

## Scope

Doctor reads the project declarations and local files. It lists declared effects and default agent membership. It detects exact generator placeholder text. A match can occur in commented code. A customised or reformatted stub may not match. Runtime behaviour stays unverified until tested separately.

Owner and review-date reminders identify empty fields and TODO values. They do not establish responsibility, valid review dates or production readiness. The configuration summary retains the existing checks and thresholds.

Use `npm run --silent humanmax -- doctor --fix-prompt` for the local prompt. It contains fixed text selected by issue category. Review the prompt before sharing it. The JSON envelope also contains project information and findings. Keep that envelope local.

## Release scope

The publication dry run with npm 11.19.0 selected Core, project generator, CLI, create-humanmax-agent and the humanmax wrapper at 0.3.0. Contracts, findings and runtime remain on 0.2.0. Existing projects keep their installed versions. Review the new registration file before migrating an older starter.

The packed distribution test exercises independent installation and relocation. It checks the mock order, refund review, tool trial, changelog, prompt and incomplete eval. The test accepts npm 11 array output and npm 12 workspace-keyed output and verifies package identity and integrity.

## Remaining checks

The release script expects npm 11 workspace version output. Use the CI-pinned npm 11.19.0 for the publication dry run. Local npm 12.2.2 emits a different default version format and fails preflight before writes.

Hosted CI, CodeQL and public installation of 0.3.0 remain unverified. The publish job requires a push to main after human review. Verify the registry and run a clean public install after publication.

## Local evidence

```text
Node v26.12.1
npm run build                 exit 0
npm run typecheck             exit 0
npm test                      tests 176 pass 176 fail 0 skipped 0
node scripts/check-scaffold.mjs    scaffold ok (26 required paths)
npm audit --audit-level=low   found 0 vulnerabilities
node packages/cli/verification/distribution.mjs    distribution: PASS
node scripts/publish-workspaces.mjs --dry-run      npm 11.19.0 exit 0
```
