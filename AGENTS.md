# Project rules

Controls Plus for YouTube: a Firefox extension that adds advanced controls to the YouTube player.
Internal name / prefix: `yontrols` (CSS classes, element IDs, events, storage namespace).

## Stack
- WXT + TypeScript, Manifest V3, Firefox (min. version 128). No UI framework.
- Every new feature comes with unit tests (Vitest, `tests/*.test.ts`) and steps in the browser test (`tests/browser.mjs`).

## Testing
- During normal work run only `pnpm test` and `pnpm exec tsc --noEmit`.
- Run the browser test (`pnpm test:browser`, several minutes) only when asked, or once a feature is finished (before commit, push or merge).
- Even then run only the relevant steps: `ONLY='<regex on step names>' pnpm test:browser`. The full suite only when explicitly asked.

## Design
- Player controls look and behave like native YouTube controls (reuse YouTube's classes, sizes, tooltips where possible). No own visual style.
- Settings page and popup look like YouTube: red accents, light and dark mode. Plain, no decoration.
- Settings cards have an icon left of the title: Material Icons as inline SVG (`src/shared/ui/icons.ts`), features use their own icon from the catalog.
- A feature's settings card is `<section data-feature="<id>">`; its header (icon, name, on/off switch) is generated, and the card is greyed out while the feature is off.
- No bundled fonts. In the player, reuse YouTube's own classes so its fonts and styles apply.
- All animations respect the "Reduce motion" setting (default: follow the browser).

## Language
- AI chats use the user's language.
- Everything that touches the repo is English: code, identifiers, comments, commit messages, docs, PR texts.
- All user-facing strings go through i18n (`_locales/<lang>/messages.json`). No hardcoded UI text. Locales: `en` (default), `de`. Add every new key to both.

## Features
- Every feature gets hotkey support wherever it makes sense, configurable in the hotkey section. No hardcoded shortcuts.
- Every feature's behavior (step sizes, modifiers, defaults) is configurable when reasonable, with sensible defaults.
- Build reusable building blocks in shared modules; features use them instead of their own copies: toast/OSD (`src/shared/ui/toast.ts`), wheel stepper (`src/shared/input/wheel.ts`), hotkey dispatcher (`src/shared/hotkeys/`), settings form binding (`src/shared/ui/bind-settings.ts`), settings schema (`src/shared/settings/schema.ts`), reduce motion (`src/shared/ui/motion.ts`).
- Use the shared hotkey dispatcher and wheel stepper; they handle typing guards, trackpads and inversion.
- YouTube is an SPA: handle navigation (`yt-navigate-finish`) and player re-creation; never assume the DOM exists once.
- Optional host permissions (e.g. embedded players on other sites) are requested at runtime from a settings toggle.
- Embedded players: decide for every feature whether it makes sense there. If so, its player button goes left of fullscreen (`addPlayerButton` does that); add steps to the browser test's embed block. YouTube's newer embed keeps its controls outside the player element: map them with `playerForInput` / `controlsOf`, not `closest()`.

## Code
- Keep it minimal. No dependencies unless they clearly pay off.
- One folder per feature; features register themselves and don't depend on each other.
- Adding a feature: `src/features/<id>/info.ts` (static `FeatureInfo`) and `index.ts` (`Feature`), listed in `FEATURES` (`src/features/catalog.ts`) and `FEATURE_IMPLEMENTATIONS` (`src/features/index.ts`); its settings go in the schema, its card in `src/entrypoints/options/index.html`.
- Settings have a single schema with defaults, stored in `storage.sync`; never read raw storage keys elsewhere. Import must tolerate unknown/missing keys (fall back to defaults).
- Until the first store release: no migration code for old settings formats and no special handling for newly added permissions; breaking old configs is fine. Remove this rule at release.
- The many fine-grained settings and a large browser test are intended. When simplifying, target `src/`, not the set of settings or the tests.

## Git
- Commit or push only when explicitly asked.
- Meaningful, small commits with imperative messages (`Add speed wheel control`).
- New features go on a new branch (`feature/<name>`) unless a fitting branch already exists. `main` stays working.
- This applies to every change, including dev tooling and config: never edit on `main`.
- Parallel sessions: before starting work, check the main checkout. If it is not on `main` and its branch doesn't fit the task, or it has uncommitted changes from other work, never switch branches there: another session is likely using it. Instead create a native Claude worktree (`.claude/worktrees/`), rename its branch to `feature/<name>`, and work there. When the work is finished, ask whether to keep or remove the worktree.
- Open work and future ideas live in `PLAN.md` (not committed).
