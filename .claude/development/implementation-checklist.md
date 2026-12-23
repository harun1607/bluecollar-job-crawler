# CMS Implementation Checklist

Use this checklist as a planning aid. Do not assume every item is in scope for every milestone.

## Discovery
- [ ] Read mentor task notes and approved CMS design.
- [ ] Inspect repository structure and existing scripts.
- [ ] Inspect current PostgreSQL schema, migrations, and data dictionary.
- [ ] Map existing crawler-to-staging data flow.
- [ ] Confirm backend framework, authentication, and migration tooling.

## Foundation
- [ ] Define frontend/backend service boundary.
- [ ] Define environment variable names and safe examples.
- [ ] Establish API response and error conventions.
- [ ] Establish authentication and authorization approach.
- [ ] Establish database migration and rollback procedure.

## Backend
- [ ] Define typed request/response contracts.
- [ ] Validate all external input at runtime.
- [ ] Implement authorization on protected operations.
- [ ] Implement staging review operations.
- [ ] Implement publish/finalization rules.
- [ ] Add auditability for review decisions where required.
- [ ] Add tests for success and failure paths.

## Frontend
- [ ] Implement approved layouts and navigation.
- [ ] Implement authentication-aware routing.
- [ ] Implement staging/review screens from the approved design.
- [ ] Implement forms, validation, loading, empty, and error states.
- [ ] Implement publish/reject actions with clear confirmation and feedback.
- [ ] Verify responsive behavior and accessibility basics.

## Database
- [ ] Add reviewed migrations.
- [ ] Preserve raw/staging versus final-table constraints.
- [ ] Verify foreign keys, indexes, nullability, and uniqueness.
- [ ] Test transaction and failure behavior.
- [ ] Update ERD and data dictionary.

## Release readiness
- [ ] Run tests, type checks, lint, and build.
- [ ] Review security and permissions.
- [ ] Review migration safety.
- [ ] Review Git diff for unrelated changes and secrets.
- [ ] Update setup and operational documentation.
