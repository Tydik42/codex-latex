#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
root=$PWD
bin="$HOME/.local/bin"
overlay=false
shortcut=false
for opt in "$@"; do
  case "$opt" in
    --overlay) overlay=true ;;
    --kitty) overlay=true; shortcut=true ;;
    *) echo "Usage: ./install.sh [--overlay | --kitty]" >&2; exit 2 ;;
  esac
done
for tool in node npm codex fc-match python3 kitten; do
  command -v "$tool" >/dev/null || { echo "Missing $tool" >&2; exit 1; }
done
link_command() {
  local name="$bin/$1" target="$root/src/$2"
  if [[ -L "$name" && $(readlink "$name") == "$target" ]]; then return; fi
  if [[ -e "$name" || -L "$name" ]]; then
    echo "Keeping existing $name. This checkout provides $target." >&2
    return 1
  fi
  ln -s "$target" "$name"
}
npm ci --ignore-scripts --no-fund --no-audit
npm test
python3 -B -m unittest discover -s test
mkdir -p "$bin"
if link_command codex-math inline.py; then
  echo "Start Codex in Kitty with $bin/codex-math"
fi
link_command codex-latex cli.cjs || exit 1
if $overlay; then
  codex plugin marketplace add "$root"
  codex plugin add latex@codex-latex
  echo "For the optional viewer, restart Codex and check /hooks."
fi
if $shortcut; then
  conf="${XDG_CONFIG_HOME:-$HOME/.config}/kitty/kitty.conf"
  mkdir -p "$(dirname "$conf")"
  line="map ctrl+shift+m launch --type=overlay \"$bin/codex-latex\""
  if [[ -f $conf ]] && grep -Fxq "$line" "$conf"; then exit 0; fi
  if [[ -f $conf ]] && grep -Eiq '^[[:space:]]*map[[:space:]]+(ctrl\+shift|kitty_mod)\+m[[:space:]]' "$conf"; then
    echo "Shortcut already bound. Pick another key for: $line" >&2
    exit 1
  fi
  printf '\n# Codex LaTeX\n%s\n' "$line" >>"$conf"
  echo 'Reload Kitty with Ctrl+Shift+F5, then press Ctrl+Shift+M.'
fi
