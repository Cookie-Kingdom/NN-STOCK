<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

---

# Project Context for Codex

- Talk to the developer in Thai; keep code and documentation in their existing language.
- "repo" means this folder; "vault" means the Obsidian vault at `C:\Web Documents\NN-Stock`. In the app and the vault, "Project" is a sales group in the sidebar, never this folder.
- At the start of work, read `CLAUDE.md`: it holds the vault map, the workflow, commands, architecture and production cautions. It is gitignored, so a new clone may not have it; then report it missing rather than guessing. Claude Code is the primary workflow; reuse its sources rather than keeping a second specification.
- Before building or changing a page, read the vault's `System/Pages/<page>.md`; for a component, hook or function, start at `System/Shared code.md`. Reuse what exists.
- In the vault, never read `env.md`, `Text Holder.md` or any image; change `Client/` only when asked; never delete a file without naming it to the developer first.
- Inspect the current branch and working tree before editing. Preserve ongoing Claude Code work; do not switch branches or include unrelated changes when the checkout is dirty.

---

# Git Workflow

Work on `main`; the developer says when to use another branch. `archive/phase-2` is an old line: never merge it.

- Inspect the branch and working tree first. Preserve unrelated changes; if a dirty
  checkout is on another branch, stay there and report it.
- Commit only when the developer asks; the developer pushes and merges.
- Finish only when `pnpm build` and `pnpm lint` pass.

---

# Storybook After the Work Is Done

Build and check UI in the app with `pnpm dev`. When the developer confirms the work is
done or asks for the commit, bring Storybook up to date: add or update the story next to
each changed atom, molecule or organism (`src/components/<level>/X.stories.tsx`), covering
the changed states in light and dark, and delete stories and fixtures nothing uses any
more. Templates and pages have no stories.

```bash
pnpm storybook                            # http://localhost:6006, no Supabase needed
```

Organism stories:

- Data comes from `.storybook/fixtures.ts`, built with the real `mutate()`. Extend those
  fixtures rather than hand-writing `Database` objects.
- `@/lib/persistence` and `@/lib/session` are aliased to `.storybook/mocks/`; saves show
  in the Actions panel. A component that reads `latestDatabase()` needs the story to set
  `parameters: { db }` (or pass a `db` arg).
- Forms and dialogs go in a file tagged `!autodocs` — modal `<dialog>`s would stack on a
  Docs page.
