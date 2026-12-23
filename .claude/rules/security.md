# Security Rules

- Treat all user input, Telegram messages, OCR text, uploaded files, and external API responses as untrusted.
- Validate and normalize input at API boundaries. Use allowlists for enums and explicit size limits for text and files.
- Prevent SQL injection with parameterized queries or the project's established query builder/ORM. Never concatenate untrusted values into SQL.
- Enforce authorization on the backend. Hiding a frontend button is not authorization.
- Store secrets only in environment variables or an approved secret manager. Never print secrets in logs or commit them.
- Do not expose stack traces, SQL errors, tokens, internal paths, or sensitive records to CMS users.
- Apply least privilege to database and service credentials.
- Use safe upload handling: validate content type and size, generate server-side filenames, and prevent path traversal.
- Add rate limits and abuse controls to sensitive endpoints when consistent with the existing architecture.
- Do not run destructive commands or access production data without explicit approval.
