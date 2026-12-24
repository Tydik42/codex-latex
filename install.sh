#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
root=$PWD
for tool in node npm codex fc-match; do
  command -v "$tool" >/dev/null || { echo "Missing $tool" >&2; exit 1; }
done
bin="$HOME/.local/bin/codex-latex"
if [[ -e "$bin" || -L "$bin" ]]; then
  [[ $(readlink "$bin") == "$root/src/cli.cjs" ]] || { echo "$bin already exists" >&2; exit 1; }
fi
npm ci --ignore-scripts --no-fund --no-audit
npm test
codex plugin marketplace add "$root"
codex plugin add latex@codex-latex
mkdir -p "$HOME/.local/bin"
ln -sfn "$root/src/cli.cjs" "$bin"
echo "Restart Codex and check /hooks. Run $bin --demo in Kitty."
if [[ ${1:-} == --kitty ]]; then
  conf="${XDG_CONFIG_HOME:-$HOME/.config}/kitty/kitty.conf"
  mkdir -p "$(dirname "$conf")"
  line="map ctrl+shift+m launch --type=overlay \"$bin\""
  if [[ -f $conf ]] && grep -Fxq "$line" "$conf"; then exit 0; fi
  if [[ -f $conf ]] && grep -Eiq '^[[:space:]]*map[[:space:]]+(ctrl\+shift|kitty_mod)\+m[[:space:]]' "$conf"; then
    echo "Shortcut already bound. Pick another key for: $line" >&2
    exit 1
  fi
  printf '\n# Codex LaTeX\n%s\n' "$line" >>"$conf"
  echo 'Reload Kitty with Ctrl+Shift+F5, then press Ctrl+Shift+M.'
fi
