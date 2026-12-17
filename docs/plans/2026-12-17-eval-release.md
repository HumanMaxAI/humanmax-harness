# Preview 0.3.1 release

Continue the [evaluation recipes plan](2026-12-16-eval-recipes.md).

1. Align CLI, project-generator, create-humanmax-agent and humanmax package manifests. Update the generated CLI pin, generator version, README, tests, snapshot and workspace lockfile. Keep Core at 0.3.0.
2. Run build, typecheck, workspace tests, audit, packed installation and publication preview. Check that the registry plan selects only these four packages.
3. Open a pull request. Merge the verified commit after CI succeeds. Monitor main CI and verify both recipes in a fresh install from public npm. A partial publication is not a complete release.
