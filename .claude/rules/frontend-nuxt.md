---
paths:
  - "cms/**"
  - "frontend/**"
  - "app/**"
  - "pages/**"
  - "components/**"
  - "layouts/**"
  - "composables/**"
  - "plugins/**"
  - "middleware/**"
---

# Nuxt.js Frontend Rules

- First inspect the actual Nuxt version, directory structure, rendering mode, modules, and package scripts.
- Follow the project's Nuxt conventions for pages, layouts, components, composables, plugins, and server routes.
- Do not assume Nuxt server routes replace the separate TypeScript backend. Confirm the intended service boundary first.
- Keep reusable UI in components and reusable client logic in composables where appropriate.
- Use typed API clients and explicit response/error handling.
- Handle loading, empty, success, validation-error, and failure states in CMS screens.
- Enforce access control on the backend even when route middleware protects navigation.
- Keep secrets and privileged credentials out of client-side runtime configuration.
- Make forms accessible: labels, keyboard behavior, useful validation messages, and clear focus states.
- Avoid fetching the same data redundantly and avoid putting business rules only in Vue components.
- Follow the approved Figma/design specification. Do not invent screens or fields when a specification exists.
