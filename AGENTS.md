# Project rules

Controls Plus for YouTube: a Firefox extension that adds advanced controls to the YouTube player.
Internal name / prefix: `controlsplus` (CSS classes, element IDs, events, storage namespace).

## Stack
- WXT + TypeScript, Manifest V3, Firefox (min. version 128). No UI framework.
- Every new feature comes with unit tests (Vitest, `tests/*.test.ts`) and steps in the browser test (`tests/browser.mjs`).

## Testing
- During normal work run only `pnpm test && pnpm check` (`check` is `tsc --noEmit`).
- Run the browser test (`pnpm test:browser`, several minutes) only when asked, or once a feature is finished (before commit, push or merge).
- Even then run only the relevant steps: `ONLY='<regex on step names>' pnpm test:browser`. The full suite only when explicitly asked.
- Browser test output: `---- <block>`, then one line per step, `ok   <step>` or `FAIL <step>` with indented details (also `     DEBUG …`), and at the end `all steps passed` or `<n> step(s) failed`. Filter it with `2>&1 | grep -E '^(ok|FAIL|----|all|[0-9]+ step| )'`. Step names: `grep -n "await step(" tests/browser.mjs`. Screenshots: `web-ext-artifacts/browser-test/`.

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
- All user-facing strings go through i18n (`public/_locales/<lang>/messages.json`). No hardcoded UI text. Locales: `en` (default), `de`. Add every new key to both.

## Features
- Every feature gets hotkey support wherever it makes sense, configurable in the hotkey section. No hardcoded shortcuts.
- Every feature's behavior (step sizes, modifiers, defaults) is configurable when reasonable, with sensible defaults.
- Build reusable building blocks in shared modules; features use them instead of their own copies: toast/OSD (`src/shared/ui/toast.ts`), wheel stepper (`src/shared/input/wheel.ts`), hotkey dispatcher (`src/shared/hotkeys/`), settings form binding (`src/shared/ui/bind-settings.ts`), settings schema (`src/shared/settings/schema.ts`), reduce motion (`src/shared/ui/motion.ts`). The hotkey dispatcher and wheel stepper already handle typing guards, trackpads and inversion.
- YouTube is an SPA: handle navigation (`yt-navigate-finish`) and player re-creation; never assume the DOM exists once.
- Optional host permissions (e.g. embedded players on other sites) are requested at runtime from a settings toggle.
- Embedded players: decide for every feature whether it makes sense there. If so, its player button goes left of fullscreen (`addPlayerButton` does that); add steps to the browser test's embed block. YouTube's newer embed keeps its controls outside the player element: map them with `playerForInput` / `controlsOf`, not `closest()`.

## Code
- Keep it minimal. No dependencies unless they clearly pay off.
- One folder per feature; features register themselves and don't depend on each other.
- Adding a feature: `src/features/<id>/info.ts` (static `FeatureInfo`) and `index.ts` (`Feature`), listed in `FEATURES` (`src/features/catalog.ts`) and `FEATURE_IMPLEMENTATIONS` (`src/features/index.ts`); its settings go in the schema, its card in `src/entrypoints/options/index.html`.
- Feature folder layout, `src/features/volume/` is the reference: `info.ts` (static info), `index.ts` (the `Feature`: DOM, events, hotkeys), `logic.ts` (pure logic and popup state, unit-tested), `youtube.ts` (access to YouTube's player API), `quick.ts` (popup quick-controls card). Only add the files a feature needs.
- Settings have a single schema with defaults, stored in `storage.sync`; never read raw storage keys elsewhere. Import must tolerate unknown/missing keys (fall back to defaults).
- Until the first store release: no migration code for old settings formats and no special handling for newly added permissions; breaking old configs is fine. Remove this rule at release.
- The many fine-grained settings and a large browser test are intended. When simplifying, target `src/`, not the set of settings or the tests.

## Git
- Meaningful, small commits with imperative messages (`Add speed wheel control`).
- New features go on a new branch (`feature/<name>`) unless a fitting branch already exists. `main` stays working.
- This applies to every change, including dev tooling and config: never edit on `main`.
- Parallel sessions: before starting work, check the main checkout. If it is not on `main` and its branch doesn't fit the task, or it has uncommitted changes from other work, never switch branches there: another session is likely using it. Instead create a native Claude worktree (`.claude/worktrees/`), rename its branch to `feature/<name>`, and work there. When the work is finished, ask whether to keep or remove the worktree. Because of the renamed branch, `ExitWorktree` with `remove` refuses at first; once the user has agreed to remove it, call it again with `discard_changes: true` (the branch itself is kept).
- Open work and future ideas live in `PLAN.md` (not committed).
