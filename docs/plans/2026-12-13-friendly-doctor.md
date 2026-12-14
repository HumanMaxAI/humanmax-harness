# Friendly Doctor and Preview release candidate

1. In packages/cli/src/{doctor,index,project,args}.ts extend doctor with declared tools, local guidance and an optional copyable fix prompt. Preserve Core findings, exit codes and JSON. Use validated declarations only. No execution, uploads or automated fixes.
2. In packages/project-generator/src/{add,index,generate}.ts share the exact stub template. Report static markers separately from runtime evidence. Document doctor in the starter and CLI. Test malformed declarations, untrusted data, missing evidence, pack drift, stub edits and unchanged files.
3. Coordinate the 0.3.0 candidate in the core, generator, CLI, bootstrap and humanmax wrapper manifests, generated pins, package documentation and shared package-lock.json. Leave unchanged packages on 0.2.0. Verify package resolution in packages/cli/verification/distribution.mjs.
4. Run build, typecheck, workspace tests, scaffold checks, npm audit, packed distribution and publication dry run. Record gaps in a release review. Main CI owns publication after human merge.
