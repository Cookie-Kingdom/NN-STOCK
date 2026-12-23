<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

---

# Project Context for Codex

- Talk to the developer in Thai; keep code and documentation in their existing language.
- "repo" means this folder; "vault" means the Obsidian vault at `C:\Web Documents\NN-Stock`. In the app and the vault, "Project" is a sales group in the sidebar, never this folder.
- At the start of work, read `CLAUDE.md`: it holds the vault map, the Phase 2 workflow, commands, architecture and production cautions. It is gitignored, so a new clone may not have it; then report it missing rather than guessing. Claude Code is the primary workflow; reuse its sources rather than keeping a second specification.
- Before building or changing a page, component, hook or function, read the vault's `System/Pages/<page>.md` and `System/Shared code.md`, and reuse what exists. Before changing behavior, read the decision notes in `New Features/Implement/<round>/`.
- In the vault, never read `env.md`, `Text Holder.md` or any image; change `Client/` only when asked; never delete a file without naming it to the developer first.
- Inspect the current branch and working tree before editing. Preserve ongoing Claude Code work; do not switch branches or include unrelated changes when the checkout is dirty.

---

# Git Workflow

No branch is fixed. Phase 2 follows the Requirement Checklist: one branch per topic, off `main`, named after the topic in English (topic 1 is `feature/system-restructure`). The earlier line is `archive/phase-2`: never merge it.

- Inspect the branch and working tree first. Preserve unrelated changes; if a dirty
  checkout is on another branch, report it before switching.
- Commit only when the developer asks; the developer pushes and merges.
- Finish only when `pnpm build` and `pnpm lint` pass.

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
