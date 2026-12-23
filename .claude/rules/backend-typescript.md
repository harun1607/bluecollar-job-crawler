---
paths:
  - "src/**"
  - "server/**"
  - "api/**"
  - "backend/**"
---

# TypeScript Backend Rules

- Inspect the existing runtime, framework, module system, validation library, and database access layer before coding.
- Keep controllers/handlers thin. Put business rules in focused services or domain modules following existing conventions.
- Validate all external input at the boundary. TypeScript types do not validate runtime data.
- Use explicit DTOs or schemas for request and response contracts.
- Apply authentication and authorization consistently to every protected operation.
- Use parameterized database operations and transactions for multi-step state changes.
- Return stable, documented error shapes. Do not leak internal exception details.
- Make asynchronous work observable with structured logs and useful correlation identifiers.
- Do not change crawler orchestration or ingestion semantics as a side effect of CMS work.
