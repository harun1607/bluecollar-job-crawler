# Architecture Rules

## Boundaries
- Nuxt.js owns presentation, page navigation, client-side interaction, and frontend state.
- The TypeScript backend owns business rules, authorization, request validation, and persistence orchestration.
- PostgreSQL owns durable relational data and database-enforced integrity.
- Crawler/OCR ingestion remains a distinct concern. CMS features must not accidentally couple UI code to crawler internals.

## Contracts
- Define API request/response contracts explicitly and keep shared types in the repository's established location.
- Do not duplicate business validation only in the frontend.
- Keep error responses consistent and documented.
- Avoid circular dependencies and hidden cross-layer imports.

## Change discipline
- Inspect the current architecture before adding frameworks, packages, folders, or abstractions.
- Prefer small modules with clear responsibilities.
- Avoid premature microservices, generic frameworks, and unnecessary design patterns.
- Document architecture decisions when a choice has long-term consequences.
