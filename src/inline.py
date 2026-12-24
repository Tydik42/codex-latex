#!/usr/bin/env python3
"""Run the stock Codex TUI and typeset math rows in Kitty's scrollback."""
import base64
import errno
import fcntl
import json
import os
from pathlib import Path
import pty
import re
import select
import shutil
import signal
import struct
import subprocess
import sys
import termios
import tty

WORKER = Path(__file__).resolve().with_suffix('.cjs')
# Codex insert_history.rs sets the top scroll margin to 1 and moves to
# column 1. Never transform cursor-addressed input, menus, or other regions.
HEADER = re.compile(rb'\x1b\[1;(\d+)r\x1b\[(\d+);1H(?=\r\n)')
END = b'\x1b[r'
NL = b'\r\n'
START = re.compile(r'\\begin\{((?:align|aligned|equation|gather|multline|cases|[pbvBV]?matrix)\*?)\}')
MARK = re.compile(r'\\[\[(]|\$\$|\$\S.*(?<!\s)\$(?!\d)|\\begin\{')


def window():
    return struct.unpack('HHHH', fcntl.ioctl(1, termios.TIOCGWINSZ, bytes(8)))


class Renderer:
    process = None

    def close(self):
        if self.process:
            self.process.kill()
            self.process.wait()
            self.process.stdin.close()
            self.process.stdout.close()
            self.process = None

    def __call__(self, text):
        rows, cols, px, py = window()
        if cols < 18 or not rows or len(text) > 16000:
            return
        cw = max(6, round(px / cols)) if px else 12
        ch = max(10, round(py / rows)) if py else 24
        request = dict(text=text, width=min(3800, (cols-3)*cw), size=min(48, round(ch*.82)))
        try:
            if not self.process:
                self.process = subprocess.Popen(
                    ['node', '--max-old-space-size=256', str(WORKER)],
                    stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL)
            p = self.process
            p.stdin.write(json.dumps(request).encode() + b'\n')
            p.stdin.flush()
            if not select.select([p.stdout], [], [], 4)[0]:
                self.close()
                return
            line = p.stdout.readline()
            if not line:
                self.close()
                return
            if line == b'\n':
                return
            png = base64.b64decode(line)
            # icat encodes virtual placements with Unicode placeholders.
            # These cells move with the surrounding text during scrolling.
            result = subprocess.run([
                'kitten', 'icat', '--unicode-placeholder', '--stdin=yes',
                '--transfer-mode=stream', '--align=left',
                f'--use-window-size={cols},{rows},{cols*cw},{rows*ch}'],
                input=png, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL,
                timeout=3, check=True).stdout
            if b'\x1b_G' in result and '\U0010eeee'.encode() in result:
                return re.split(rb'\n\r?|\r\n', result.strip(b'\r\n'))
        except (OSError, ValueError, subprocess.SubprocessError):
            self.close()


def plain(line):
    # Keep syntax-highlighted code, user prompts and hyperlinks intact.
    if not line.startswith(b'\x1b[K'):
        return ''
    body = line[3:].removesuffix(b'\x1b[0m')
    bullet = '\x1b[2m• \x1b[22m'.encode()
    if body.startswith(bullet):
        body = body[len(bullet):]
    elif body.startswith(b'  '):
        body = body[2:]
    else:
        return ''
    if b'\x1b' in body or b'\t' in body:
        return ''
    return body.decode(errors='replace').strip()


def closing(text):
    for start, end in [(r'\[', r'\]'), ('$$', '$$'), (r'\(', r'\)')]:
        if text.startswith(start) and end not in text[len(start):]:
            return end
    env = START.match(text)
    if env:
        end = r'\end{' + env[1] + '}'
        if end not in text:
            return end


class History:
    def __init__(self, render):
        self.render = render
        self.buffer = b''
        self.block = []
        self.end = None

    def reset(self):
        self.block.clear()
        self.end = None

    def region(self, body, row, limit):
        out = []
        for line in body.split(NL)[1:]:
            row = min(row + 1, limit)
            text = plain(line)
            previous = 0
            if not text or len(self.block) >= 60:
                self.reset()
            if self.end:
                if self.end in text:
                    previous = len(self.block)
                    text = '\n'.join(self.block + [text])
                    self.reset()
                else:
                    self.block.append(text)
                    text = ''
            elif text and (end := closing(text)):
                self.end = end
                self.block.append(text)
                text = ''
            image = self.render(text) if MARK.search(text) else None
            if not image:
                out.extend((NL, line))
                continue
            # Stream unfinished blocks verbatim. Replace their visible rows
            # when the closing delimiter arrives, without crossing the margin.
            up = min(previous, row-1)
            out.append(NL)
            if up:
                out.append(f'\x1b[{up}A'.encode())
            image += [b''] * max(0, up + 1 - len(image))
            # The foreground color encodes the image ID across all rows.
            out.append(b'\x1b[0m')
            out.append(NL.join(b'\x1b[K  ' + part for part in image))
            out.append(b'\x1b[0m')
            row = min(limit, row - up + len(image) - 1)
        return b''.join(out)

    def feed(self, data):
        self.buffer += data
        out = []
        while self.buffer:
            match = HEADER.search(self.buffer)
            if not match:
                # A PTY read can stop halfway through either control sequence.
                partial = re.search(rb'\x1b\[1;\d{0,5}(?:r(?:\x1b(?:\[\d{0,5}(?:;(?:1(?:H\r?)?)?)?)?)?)?$', self.buffer[-32:])
                split = len(self.buffer) - len(partial[0]) if partial else -1
                if split < 0:
                    split = len(self.buffer)
                    for n in (3, 2, 1):
                        if self.buffer.endswith(b'\x1b[1;'[:n]):
                            split -= n
                            break
                out.append(self.buffer[:split])
                self.buffer = self.buffer[split:]
                break
            end = self.buffer.find(END, match.end())
            if end < 0:
                out.append(self.buffer[:match.start()])
                self.buffer = self.buffer[match.start():]
                break
            out.append(self.buffer[:match.end()])
            body = self.buffer[match.end():end]
            limit, row = map(int, match.groups())
            if 1 <= row <= limit and limit > 1 and len(body) < 500000:
                out.append(self.region(body, row, limit))
            else:
                self.reset()
                out.append(body)
            out.append(END)
            self.buffer = self.buffer[end+len(END):]
        if len(self.buffer) > 500000:
            out.append(self.flush())
        return b''.join(out)

    def flush(self):
        data, self.buffer = self.buffer, b''
        if data:
            self.reset()
        return data


def write(fd, data):
    while data:
        data = data[os.write(fd, data):]


def main():
    args = sys.argv[1:]
    command = ['codex']
    if (not os.isatty(0) or not os.isatty(1) or os.getenv('TMUX') or
            not (os.getenv('KITTY_WINDOW_ID') or os.getenv('TERM') == 'xterm-kitty') or
            not shutil.which('kitten') or not shutil.which('node') or
            (args and args[0] in ('exec', 'e', 'review', 'app-server', 'plugin', 'login', 'mcp'))):
        os.execvp(command[0], command + args)
    if '--no-alt-screen' not in args:
        command.append('--no-alt-screen')
    command += ['-c', 'tui.rendering.math=false', *args]
    original = termios.tcgetattr(0)
    dimensions = fcntl.ioctl(1, termios.TIOCGWINSZ, bytes(8))
    pid, master = pty.fork()
    if pid == 0:
        fcntl.ioctl(0, termios.TIOCSWINSZ, dimensions)
        os.execvp(command[0], command)
    renderer = Renderer()
    history = History(renderer)

    def resize(*_):
        history.reset()
        fcntl.ioctl(master, termios.TIOCSWINSZ, fcntl.ioctl(1, termios.TIOCGWINSZ, bytes(8)))

    try:
        signal.signal(signal.SIGWINCH, resize)
        signal.signal(signal.SIGTERM, lambda *_: sys.exit(143))
        signal.signal(signal.SIGHUP, lambda *_: sys.exit(129))
        tty.setraw(0)
        while True:
            ready = select.select([0, master], [], [], .08 if history.buffer else None)[0]
            if not ready:
                write(1, history.flush())
            if master in ready:
                try:
                    data = os.read(master, 65536)
                except OSError as err:
                    if err.errno == errno.EIO:
                        break
                    raise
                if not data:
                    break
                write(1, history.feed(data))
            if 0 in ready:
                data = os.read(0, 4096)
                if not data:
                    break
                write(master, data)
        write(1, history.flush())
    finally:
        termios.tcsetattr(0, termios.TCSADRAIN, original)
        os.close(master)
        renderer.close()
    return os.waitstatus_to_exitcode(os.waitpid(pid, 0)[1])


if __name__ == '__main__':
    sys.exit(main())
