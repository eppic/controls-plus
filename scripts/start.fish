# Completion of `pnpm start <worktree>` for fish. Install it once:
#   ln -s (realpath scripts/start.fish) ~/.config/fish/conf.d/controls-plus-start.fish
# Completes the worktrees of the repository you are in, via the main checkout's scripts/start.mjs.
complete -c pnpm -f \
    -n '__fish_seen_subcommand_from start; and test (count (commandline -opc)) -eq 2' \
    -a '(node (path dirname (git rev-parse --path-format=absolute --git-common-dir 2>/dev/null))/scripts/start.mjs --list 2>/dev/null)'
