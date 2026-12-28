# Domain Docs

How the engineering skills should consume this repo's domain documentation when exploring the codebase.

## Before exploring, read these

- **`GLOSSARY.md`** at the repo root.
- **`adr/`** (root, outside `docs/` so Pages does not serve it): read ADRs that touch the area you're about to work in.

New terms and decisions go in through `/domain-modeling`; an ADR such as ADR-0002 (upstream's engine, our own UI, `adr/0002-upstream-engine-own-ui.md`) is the example.

## File structure

Single-context repo:

```
/
├── GLOSSARY.md
├── docs/agents.md   (upstream's architecture overview)
└── adr/             (decision records)
```

## Use the glossary's vocabulary

When your output names a domain concept (in an issue title, a refactor proposal, a hypothesis, a test name), use the term as defined in `GLOSSARY.md`. Don't drift to synonyms the glossary explicitly avoids.

If the concept you need isn't in the glossary yet, that's a signal — either you're inventing language the project doesn't use (reconsider) or there's a real gap (note it for `/domain-modeling`).

## Flag ADR conflicts

If your output contradicts an existing ADR, surface it explicitly rather than silently overriding:

> _Contradicts ADR-0007 (event-sourced orders) — but worth reopening because…_
