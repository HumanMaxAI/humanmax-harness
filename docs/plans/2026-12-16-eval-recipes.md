# Local evaluation recipes

1. Extend packages/project-generator/src/{add,index,generate}.ts with explicit recipes for undeclared tools and cancelled runs. Use the generated application and verify the denial reason. Keep custom stubs UNKNOWN. Record the recipe in CHANGELOG.md.
2. Update packages/cli/src/{args,index}.ts and the CLI README. Limit --recipe to add eval. Preserve preview, JSON, exit codes and file ownership. Show test results and next steps without dumping application logs.
3. Add negative and integration cases to CLI and generator tests. Check that an unexpected denial fails and missing evidence stays UNKNOWN. Update the tree snapshot and packed distribution test.
4. Run build, typecheck, workspace tests, scaffold and packaged installation checks. Keep npm publishing separate.
