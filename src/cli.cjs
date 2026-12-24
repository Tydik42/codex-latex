#!/usr/bin/env node
const fs = require("node:fs");
const { join } = require("node:path");
const { stdin, stdout } = process;
const { entries } = require("../plugins/latex/hooks/save.cjs");
const args = process.argv.slice(2);
if (args.includes("--clear")) {
  for (const f of entries()) fs.rmSync(f, { force: true });
  process.exit(0);
}
if (args.includes("--help")) {
  console.log(
    "codex-latex [--demo | --file PATH] [--png OUTPUT] | --clear\nDefault: follow local Codex math replies in Kitty. Use - for stdin with --file and --png.",
  );
  process.exit(0);
}
function value(key) {
  const pos = args.indexOf(key);
  if (pos < 0) return;
  if (!args[pos + 1]) throw new Error("Missing argument for " + key);
  return args[pos + 1];
}
const file = args.includes("--demo")
  ? join(__dirname, "../demo.md")
  : value("--file");
const output = value("--png");
let files = entries(),
  index = 0,
  offset = 0,
  zoom = 1,
  doc,
  key;
function source() {
  if (file) return fs.readFileSync(file === "-" ? 0 : file, "utf8");
  if (files[index])
    return JSON.parse(fs.readFileSync(files[index], "utf8")).text;
}
if (output) {
  const text = source();
  if (!text) throw new Error("No answers yet. Try --demo.");
  const png = require("./render.cjs").layout(text, 1000, 25).png();
  if (output === "-") stdout.write(png);
  else fs.writeFileSync(output, png, { mode: 0o600, flag: "wx" });
} else if (!stdin.isTTY || !stdout.isTTY || file === "-") {
  console.error(
    "Interactive viewing needs a terminal. Use --png OUTPUT for export.",
  );
  process.exitCode = 1;
} else run();

function run() {
  const write = (s) => stdout.write(s);
  const clear = "\x1b_Ga=d,d=I,i=7731,q=2\x1b\\\x1b[2J\x1b[H";
  let ratio = 0.5;
  function show() {
    const cols = stdout.columns,
      rows = stdout.rows - 1;
    if (cols < 10 || rows < 3) return;
    const width = Math.min(3600, cols * 13);
    const height = Math.min(4200, Math.round(((width / cols) * rows) / ratio));
    const id = file || files[index];
    if (!id) {
      write(clear + "Waiting for a Codex reply with math...  q · exit");
      return;
    }
    const next = JSON.stringify([id, width, zoom]);
    if (key !== next) {
      doc = require("./render.cjs").layout(
        source(),
        width,
        Math.round(23 * zoom),
      );
      key = next;
    }
    offset = Math.max(0, Math.min(doc.height - height, offset));
    const data = doc.png(offset, height).toString("base64");
    let frame = clear;
    for (let i = 0; i < data.length; i += 4096) {
      const first =
        i === 0
          ? "a=T,f=100,i=7731,C=1,q=2,c=" + cols + ",r=" + rows + ","
          : "";
      frame +=
        "\x1b_G" +
        first +
        "m=" +
        (i + 4096 < data.length ? 1 : 0) +
        ";" +
        data.slice(i, i + 4096) +
        "\x1b\\";
    }
    const status =
      (file ? "" : index + 1 + "/" + files.length + "  ") +
      doc.count +
      " TeX" +
      (doc.errors ? "  " + doc.errors + " raw" : "") +
      "  " +
      Math.round(Math.min(1, (offset + height) / doc.height) * 100) +
      "%   ↑↓ scroll   ←→ history   +/- zoom   q exit";
    write(
      frame +
        "\x1b[" +
        (rows + 1) +
        ";1H\x1b[36m" +
        status.slice(0, cols - 1) +
        "\x1b[0m",
    );
  }
  function exit(code = 0) {
    stdin.setRawMode(false);
    write(clear + "\x1b[?25h\x1b[?1049l");
    process.exitCode = code;
    stdin.pause();
    clearInterval(timer);
  }
  process.on("SIGTERM", () => exit());
  process.on("SIGINT", () => exit());
  process.on("uncaughtException", (e) => {
    exit(1);
    console.error(e.message);
  });
  stdin.setRawMode(true);
  stdin.setEncoding("utf8");
  stdin.on("data", (s) => {
    const cell = /\x1b\[6;(\d+);(\d+)t/.exec(s);
    if (cell && +cell[1] && +cell[2]) ratio = +cell[2] / +cell[1];
    else if (["q", "\x03", "\x1b"].includes(s)) return exit();
    else if (s === "j" || s === "\x1b[B") offset += 90;
    else if (s === "k" || s === "\x1b[A") offset -= 90;
    else if (s === "g") offset = 0;
    else if (s === "G") offset = Infinity;
    else if ("+-=".includes(s))
      zoom = Math.max(0.6, Math.min(3, zoom + (s === "-" ? -0.2 : 0.2)));
    else if (!file && ["\x1b[D", "\x1b[C", "h", "l"].includes(s)) {
      index = Math.max(
        0,
        Math.min(
          files.length - 1,
          index + (["h", "\x1b[D"].includes(s) ? 1 : -1),
        ),
      );
      offset = 0;
    } else return;
    show();
  });
  const timer = setInterval(() => {
    if (file) return;
    const latest = entries();
    if (latest[0] !== files[0]) {
      files = latest;
      index = offset = 0;
      key = null;
      show();
    }
  }, 700);
  stdout.on("resize", () => {
    write("\x1b[16t");
    show();
  });
  write("\x1b[?1049h\x1b[?25l\x1b[16t");
  show();
}
