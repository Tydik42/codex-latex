# Codex LaTeX

Open a typeset copy of the latest math answer over Codex CLI in Kitty.
Press **Ctrl+Shift+M** to read it and **q** to return to the conversation.
Or run `codex-latex` in a second Kitty pane to follow completed answers automatically.

![Gaussian integral, rotation matrix and geometric series rendered by codex-latex](preview.png)

## Install

Install Codex CLI, Kitty, Node.js, npm and
fontconfig (`fc-match`). Use a monospace font with coverage for your language.
No TeX distribution, browser or Kitty remote control is needed.

```bash
git clone https://github.com/Tydik42/codex-latex.git
cd codex-latex
./install.sh --kitty
codex-latex --demo
```

Keep the checkout in place. The installer uses npm ci, runs the tests, registers
a local Codex marketplace and plugin, and symlinks the viewer in
`~/.local/bin`. Put that directory on PATH. Omit `--kitty` to skip editing
kitty.conf. Check for shortcut conflicts in included config files before enabling it.

1. Reload Kitty with **Ctrl+Shift+F5** or restart it.
2. Restart Codex CLI. Open `/hooks`, review the **Stop** command for
   `latex@codex-latex`, and trust it if you agree with the storage described below.
3. Ask Codex to explain a formula using LaTeX delimiters. After the answer
   finishes, press **Ctrl+Shift+M**. Earlier chat history is not imported.

The [Stop hook](https://learn.chatgpt.com/docs/hooks) receives the final answer.
The plugin leaves the original Codex transcript unchanged. This viewer needs
the Kitty graphics protocol and a local filesystem shared with the hook.
Run directly in Kitty, outside tmux or screen.

## Controls

| Key | Action |
| --- | --- |
| ↑ ↓ or k j | Scroll |
| ← → or h l | Older / newer answer |
| g G | Top / bottom |
| + − | Zoom in / out |
| q or Esc | Close viewer |

```bash
codex-latex --file demo.md
codex-latex --file demo.md --png example.png
codex-latex --png latest.png
codex-latex --clear
```

PNG export refuses to overwrite an existing file. Pipe Markdown with
`--file - --png output.png`. Press q to close the demo.

## Rendering and privacy

MathJax 3 typesets inline `$...$` and `\(...\)`, display `$$...$$` and
`\[...\]`, common AMS environments and fenced math, tex or latex blocks.
Use one backslash for TeX commands. resvg rasterizes the page locally.
Unsupported formulas appear as source in pink. This is a math viewer with
simplified surrounding Markdown. It does not compile full LaTeX documents,
load arbitrary packages, or run shell commands from formulas. Wide equations
shrink to fit. Complex Markdown, unusual fonts and very large expressions may
render imperfectly.

The hook stores up to 12 **whole final answers** with likely math delimiters
across sessions in `~/.cache/codex-latex` (new directory mode 0700, files 0600).
It skips messages longer than 200,000 UTF-16 code units. The detector can also
match prices and code. All open viewers switch to the newest saved answer.
Avoid using this on sensitive chats or while presenting unrelated sessions.
The plugin and viewer send no answers to external services. Use
`codex-latex --clear` to erase saved entries.

If the viewer keeps waiting, check `/hooks` for trust and make sure Node is
available to Codex. The demo works independently of the hook.

## Uninstall

```bash
codex plugin remove latex@codex-latex
codex plugin marketplace remove codex-latex
codex-latex --clear
unlink ~/.local/bin/codex-latex
```

Remove the Codex LaTeX shortcut from kitty.conf if enabled, reload Kitty,
then remove the checkout if desired.
