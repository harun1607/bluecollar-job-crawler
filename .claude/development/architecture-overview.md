# Architecture Overview

## Current target
The CMS target stack is:
- Frontend: Nuxt.js
- Backend/API: TypeScript service
- Database: PostgreSQL

This document records the intended responsibility split. It is not permission to introduce a new framework or replace existing project components.

## Logical flow
1. A user interacts with the Nuxt CMS.
2. Nuxt sends an authenticated request to the TypeScript API.
3. The API authenticates and authorizes the user, validates input, and applies business rules.
4. The API reads or writes PostgreSQL using the repository's established data-access layer.
5. The API returns a stable response contract.
6. Nuxt renders the result and handles loading, empty, and error states.

## Crawler integration
Telegram ingestion and OCR produce raw/staging data. The CMS supports review and curation of those records. Publishing must enforce final job-post requirements and preserve source traceability where supported by the schema.

## Decisions to confirm from the repository/mentor
- Backend framework and runtime.
- API style and versioning.
- Authentication and role/permission model.
- Database driver or ORM.
- Migration tool.
- File/media storage strategy.
- Deployment topology and environment strategy.

Do not mark these decisions as finalized until verified.
