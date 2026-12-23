# Testing Rules

- Inspect existing test tooling and scripts before selecting commands or adding frameworks.
- Add or update tests for changed business behavior, validation, permissions, and data transformations.
- Test both valid and invalid inputs at important boundaries.
- For database behavior, cover constraints, transactions, and failure paths where practical.
- For API behavior, cover success, validation failure, unauthorized access, and not-found cases where applicable.
- Do not claim tests passed unless the command was actually run and its exit status checked.
- If tests cannot run, state the blocker and provide the exact unverified area.
