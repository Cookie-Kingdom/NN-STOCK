<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

---

# Project Context for Codex

- Talk to the developer in Thai; keep code and documentation in their existing language.
- At the start of project work, read `CLAUDE.md` for the shared architecture, commands and operational constraints, then `docs/codex-context.md` for the documentation map and checkout caveats. Claude Code is the primary workflow; reuse its sources rather than maintaining a second specification.
- Before planning or changing behavior, read the relevant notes in the Obsidian vault at `C:\Web Documents\NN-Stock`, especially `Tasks.md` and `Spec/Account Stocking v2/Spec v2.md`. Confirm a card's status against git and the code; vault notes can describe work on other branches.
- Inspect the current branch and working tree before editing. Preserve ongoing Claude Code work; do not switch branches or include unrelated changes when the checkout is dirty.

---

# Git Workflow

Work directly on `main` for all project work, including card work and fixes.
Do not create task branches or worktrees, or merge work through `develop`.

- Inspect the branch and working tree first. Preserve unrelated changes; if a dirty
  checkout is on another branch, report it before switching.
- Keep each task's changes separate from unrelated work when committing on `main`.
- Finish only when the card's `Acceptance:` line holds and `pnpm build` and
  `pnpm lint` pass.

---

# UI Changes Start in Storybook

UI changes to atoms, molecules and organisms (new component, restyle, layout, state
or variant) are built in Storybook first and wired into the app second.
Templates and pages have no Storybook stories; build and check those layers directly
in the app with `pnpm dev`. Their child components still follow Storybook-first.

```bash
pnpm storybook                            # http://localhost:6006, no Supabase needed
```

1. Add or update the story next to the component (`src/components/<level>/X.stories.tsx`),
   covering the states you change, in both light and dark (toolbar toggle).
2. Get the component right in Storybook.
3. Only then use it in the real page/workspace and check it in `pnpm dev`.

Organism stories:

- Data comes from `.storybook/fixtures.ts`, built with the real `mutate()`. Extend those
  fixtures rather than hand-writing `Database` objects.
- `@/lib/persistence` and `@/lib/session` are aliased to `.storybook/mocks/`; saves show
  in the Actions panel. A component that reads `latestDatabase()` needs the story to set
  `parameters: { db }` (or pass a `db` arg).
- Forms and dialogs go in a file tagged `!autodocs` — modal `<dialog>`s would stack on a
  Docs page.
