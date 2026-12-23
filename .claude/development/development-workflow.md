# Development Workflow

## Before starting a task
- Read the relevant mentor task/specification and current CMS design.
- Check `git status` and the active branch.
- Inspect existing implementation and database schema.
- Identify acceptance criteria and affected layers.
- Record assumptions and risks.

## Implementation sequence
1. Confirm requirements and user flow.
2. Confirm data model and API contract.
3. Implement database migration and tests when schema changes are needed.
4. Implement backend validation, authorization, and business logic.
5. Implement Nuxt UI and API integration.
6. Add or update tests.
7. Update documentation.
8. Review the full diff.

## Completion report
Report:
- What changed and why.
- Files changed.
- Database/API impact.
- Commands and tests executed, with actual results.
- Known limitations and remaining work.

## Git safety
Do not commit, push, reset, force-push, or discard changes unless explicitly requested.
