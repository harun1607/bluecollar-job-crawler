# Coding Standards

- Follow the repository's formatter, linter, TypeScript configuration, naming, and module conventions.
- Prefer strict types. Avoid `any`; if unavoidable, isolate it and explain why.
- Handle errors explicitly. Do not swallow exceptions or return fake success values.
- Keep functions focused and side effects visible.
- Use descriptive names and avoid unexplained constants.
- Avoid duplicated business logic. Extract shared logic only when reuse is real.
- Do not add dependencies for functionality already available in the project or platform.
- Do not leave debug logs, dead code, commented-out implementations, or TODOs without context.
- Keep changes scoped. Do not reformat unrelated files.
