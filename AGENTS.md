# Project agent guidance

This project uses OpenSpec for spec discipline. The source of truth for
*what the system does* lives in `openspec/specs/`. The source of truth for
*how we work* lives in `openspec/config.yaml`.

When making changes, follow the OpenSpec workflow:
  /opsx:propose  →  /opsx:apply  →  /opsx:archive

Do not invent specs. If a spec doesn't exist for what you're being asked
to do, propose one first.

Tools/commands you should default to:
  pnpm typecheck · pnpm lint · pnpm test:unit · pnpm test:e2e
