# Preview 0.3.0 release preflight

The npm 12 issue in the [candidate review](2026-12-13-friendly-doctor.md) is resolved. The release script requests JSON explicitly. It reads a workspace version string from npm 11 and a nested version field from npm 12.

The npm 12 regression test failed before the change. All 14 publication tests passed after the change. Invalid workspace names and version shapes stop the tested preflight before registry access.

## Verification

1. Run `node scripts/publish-workspaces.mjs --dry-run` with npm 11.19.0 and npm 12.2.2.
2. Compare the outputs. Both commands exited 0. The outputs matched byte for byte.

```text
skip @humanmax/contracts@0.2.0 (already on the registry)
skip @humanmax/findings@0.2.0 (already on the registry)
would publish @humanmax/core@0.3.0
skip @humanmax/runtime-harness@0.2.0 (already on the registry)
would publish @humanmax/project-generator@0.3.0
would publish @humanmax/cli@0.3.0
would publish create-humanmax-agent@0.3.0
would publish humanmax@0.3.0
```

Local checks also completed.

```text
npm run build                                      exit 0
npm run typecheck                                  exit 0
npm test                                           tests 178 pass 178 fail 0 skipped 0
node scripts/check-scaffold.mjs                    scaffold ok (26 required paths)
npm audit --audit-level=low                        found 0 vulnerabilities
node packages/cli/verification/distribution.mjs     distribution: PASS
```

The dry runs did not publish packages. Hosted CI, CodeQL and public installation of 0.3.0 remain unverified.
