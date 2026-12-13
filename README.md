# Controls Plus for YouTube™

Firefox extension that adds advanced controls to the YouTube player, styled like the native controls.

## Features
- **Speed control** button in the player: hover to see the current speed, scroll to change it, click to toggle between 1x and your last speed.
- Modifier + mouse wheel anywhere on the player to change speed (default: Ctrl).
- Default playback speed, with an optional exception for playlists.
- **Volume control** on top of YouTube's own slider: scroll over it, or right button + wheel anywhere on the player; modifier click toggles 100% and your last volume; optional default volume for new videos.
- Volume per tab or globally for new videos, finer steps below 10%.
- **Volume booster** (off by default): keep turning up past 100%; a "!" next to the speaker icon shows it.
- **Mono** (optional): right or middle click on the speaker icon, a MONO badge clicks back to stereo.
- **Shorts as videos**: "Open as video" in the right-click menu of a short; optionally (Advanced settings) open every short that way, and loop them.
- **Themes** (off by default): recolor YouTube with a built-in theme or your own, use your system's accent color instead of YouTube's red (adjusted for contrast), or add your own CSS.
- Fully configurable hotkeys.
- Settings sync via Firefox Sync, plus import/export.

## Install
<https://eppic.github.io/controls-plus/> (signed by Mozilla, not listed on addons.mozilla.org; updates arrive automatically)

## Recommended
For a cleaner YouTube experience, pair it with [Unhook](https://addons.mozilla.org/firefox/addon/youtube-recommended-videos/).  
For hiding Sponsors, also install [SponsorBlock](https://sponsor.ajay.app/).

## Develop
```sh
pnpm start           # Firefox with the extension loaded temporarily, plus I still don't care about cookies
pnpm start <worktree>         # same for another worktree (folder name, or main), side by side; completion: scripts/start.fish
pnpm test            # unit tests
pnpm test:browser    # end-to-end on youtube.com in headless Firefox (run pnpm install first)
HEADLESS=0 pnpm test:browser   # same, with a visible window
NO_UBLOCK=1 pnpm start        # test browsers come with uBlock Origin; this skips it
SPONSORBLOCK=1 pnpm start     # adds SponsorBlock (pnpm test:browser always has it)
pnpm release         # sign via AMO (unlisted), tag vX.Y.Z (pushed if git has credentials), update the install page in ../eppic.github.io
```
Completion of `pnpm start <worktree>` in fish: run once in the main checkout, then open a new shell:
```fish
ln -s (realpath scripts/start.fish) ~/.config/fish/conf.d/controls-plus-start.fish
```

See `CLAUDE.md` for project rules.

## License
[GPL-3.0](LICENSE). Settings icons from [Material Icons](https://github.com/google/material-design-icons) (Apache 2.0).

Not affiliated with or endorsed by YouTube or Google. YouTube is a trademark of Google LLC.
