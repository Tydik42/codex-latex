# Codex LaTeX

Run `codex-math` in Kitty to see LaTeX formulas directly in the conversation.
It launches your installed Codex CLI, including its regular composer, tools
and approval dialogs. Use `codex-math resume` to reopen a session.
The original `codex` command and configuration stay unchanged.

![Gaussian integral, rotation matrix and geometric series rendered by codex-latex](preview.png)

## Install

Install Codex CLI, Kitty with `kitten`, Python 3, Node.js, npm and
fontconfig (`fc-match`). Use a monospace font with coverage for your language.
No TeX distribution, browser or Kitty remote control is needed.

```bash
git clone https://github.com/Tydik42/codex-latex.git
cd codex-latex
./install.sh
codex-math
```

Keep the checkout in place and include `~/.local/bin` in PATH.
The installer runs `npm ci` and the tests, then creates command symlinks.
It leaves existing commands from other installations untouched.
Update with `git pull --ff-only` and rerun the installer with the same options.

## Inline rendering

Ask Codex for math in `$...$`, `$$...$$`, `\(...\)` or `\[...\]`.
Run directly in a dark-themed Kitty window. The wrapper passes
`--no-alt-screen -c tui.rendering.math=false` for this invocation. It reads
[Codex history insertions](https://github.com/openai/codex/blob/main/codex-rs/tui/src/insert_history.rs)
from a local pseudo-terminal. It converts matching lines into Kitty Unicode
image placeholders via MathJax, resvg and `kitten icat`. During streaming,
a multiline block can briefly appear as TeX until its closing delimiter arrives.
No Stop hook, model instructions or separate answer cache are needed.

Changes to the Codex CLI terminal output format can affect detection.
A line containing math becomes an image,
so copy the original response from Codex when you need the source. Lines
with ANSI styling, complex wrapping, code, links, or unsupported TeX may
stay as text. Already rendered rows may wrap after a resize. For non-TTY
output, tmux or terminals without Kitty detection, the wrapper runs Codex
normally. Use `codex` directly to bypass the wrapper at any time.

## Optional full-answer viewer

Run `./install.sh --kitty` to also register the local marketplace and Stop hook,
and add a shortcut to kitty.conf. Use `--overlay` instead to skip the shortcut.
Check for conflicts in included config files first.
The separate viewer can follow answers in a second pane with `codex-latex`.
Run `codex-latex --demo` for the preview above.

1. Reload Kitty with **Ctrl+Shift+F5** or restart it.
2. Restart Codex CLI. Open `/hooks`, review the **Stop** command for
   `latex@codex-latex`, and trust it if you agree with the storage described below.
3. Ask Codex to explain a formula using LaTeX delimiters. After the answer
   finishes, press **Ctrl+Shift+M**. Earlier chat history is not imported.

The [Stop hook](https://learn.chatgpt.com/docs/hooks) receives the final answer.
The plugin leaves the original Codex transcript unchanged. This viewer needs
the Kitty graphics protocol and a local filesystem shared with the hook.
Run directly in Kitty, outside tmux or screen.

### Viewer controls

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

Only the optional Stop hook stores up to 12 **whole final answers** with likely math delimiters
across sessions in `~/.cache/codex-latex` (new directory mode 0700, files 0600).
It skips messages longer than 200,000 UTF-16 code units. The detector can also
match prices and code. All open viewers switch to the newest saved answer.
Avoid using this on sensitive chats or while presenting unrelated sessions.
The plugin and viewer send no answers to external services. Use
`codex-latex --clear` to erase saved entries.

If the viewer keeps waiting, check `/hooks` for trust and make sure Node is
available to Codex. The demo works independently of the hook.

## Uninstall

If you installed the optional viewer plugin, run the following first.

```bash
codex plugin remove latex@codex-latex
codex plugin marketplace remove codex-latex
codex-latex --clear
```

From the checkout directory, remove the symlinks created by this installation.

```bash
if [ "$(readlink ~/.local/bin/codex-math)" = "$PWD/src/inline.py" ]; then unlink ~/.local/bin/codex-math; fi
if [ "$(readlink ~/.local/bin/codex-latex)" = "$PWD/src/cli.cjs" ]; then unlink ~/.local/bin/codex-latex; fi
```

Remove the Codex LaTeX shortcut from kitty.conf if enabled, reload Kitty,
then remove the checkout if desired.
