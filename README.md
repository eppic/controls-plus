# Controls Plus for YouTube

Firefox extension that adds advanced controls to the YouTube player, styled like the native controls.

## Features
- **Speed control** button in the player: hover to see the current speed, scroll to change it, click to toggle between 1x and your last speed.
- Modifier + mouse wheel anywhere on the player to change speed (default: Ctrl).
- Default playback speed, with an optional exception for playlists.
- Fully configurable hotkeys.
- Settings sync via Firefox Sync, plus import/export.

## Install
<https://eppic.github.io/controls-plus/> (signed by Mozilla, not listed on addons.mozilla.org; updates arrive automatically)

## Recommended
For a cleaner YouTube experience, pair it with [Unhook](https://addons.mozilla.org/firefox/addon/youtube-recommended-videos/).

## Development
```sh
pnpm install
pnpm dev     # launches Firefox with the extension loaded
pnpm test
pnpm build
pnpm release  # sign via AMO (unlisted) and update the install page in ../eppic.github.io
```
See `CLAUDE.md` for project rules.

## License
[GPL-3.0](LICENSE)
