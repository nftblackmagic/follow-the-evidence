#!/usr/bin/env bash
# Link the skill into the personal skill folders of Claude Code and Codex.
# Usage: ./install.sh            install (symlinks, so `git pull` updates both)
#        ./install.sh --remove   remove the links again
set -euo pipefail

name=follow-the-evidence
src="$(cd "$(dirname "$0")" && pwd)/skills/$name"
targets=("$HOME/.claude/skills" "${CODEX_HOME:-$HOME/.codex}/skills")

for dir in "${targets[@]}"; do
	dest="$dir/$name"
	if [ -e "$dest" ] && [ ! -L "$dest" ]; then
		echo "skip   $dest (exists and is not a link; move it away first)"
		continue
	fi
	if [ "${1:-}" = "--remove" ]; then
		if [ -L "$dest" ]; then rm "$dest"; echo "removed $dest"; fi
		continue
	fi
	mkdir -p "$dir"
	ln -sfn "$src" "$dest"
	echo "linked $dest -> $src"
done
