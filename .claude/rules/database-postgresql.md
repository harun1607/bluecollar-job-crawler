---
paths:
  - "db/**"
  - "database/**"
  - "migrations/**"
  - "**/*.sql"
---

# PostgreSQL Rules

- Inspect the current schema, migration history, indexes, constraints, and data dictionary before proposing changes.
- Treat migrations as the source of schema evolution. Do not rely on manual production edits.
- Use explicit primary keys, foreign keys, unique constraints, check constraints, and nullability based on domain rules.
- Keep staging/raw ingestion requirements distinct from final/published record requirements.
- Consider transaction boundaries, locking, query plans, and indexes for frequently used CMS queries.
- Avoid destructive migrations. If data transformation or dropping a column is necessary, plan a safe staged migration and explain rollback limits.
- Use parameterized queries. Never interpolate user-provided values into SQL.
- Use `timestamptz` for instants unless the domain explicitly requires another representation. Define timezone expectations.
- Do not store derived values redundantly unless there is a documented consistency strategy.
- Update schema documentation and tests with every structural change.
