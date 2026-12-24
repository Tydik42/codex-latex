const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const { join } = require("node:path");
const { execFileSync } = require("node:child_process");
const { parts, layout } = require("../src/render.cjs");

test("inline, display, AMS and Russian prose", () => {
  const text = fs.readFileSync(join(__dirname, "../demo.md"), "utf8");
  const doc = layout(text, 580);
  assert.equal(doc.count, 5);
  assert.equal(doc.errors, 0);
  const png = doc.png(10, 300);
  assert.equal(png.readUInt32BE(16), 580);
  assert.equal(png.readUInt32BE(20), 300);
  assert.ok(png.length > 4000);
});
test("code, prices and escaped dollars stay literal", () => {
  const fence = String.fromCharCode(96).repeat(3);
  const text = [
    "\\$5 and $10 or $20",
    fence + "js",
    "$x$",
    fence,
    "",
    "\x60$z$\x60",
    fence + "math",
    "\\frac{a}{b}",
    fence,
  ].join("\n");
  assert.deepEqual(
    parts(text)
      .filter((p) => p.tex)
      .map((p) => p.tex.trim()),
    ["\\frac{a}{b}"],
  );
});
test("invalid TeX stays visible without breaking the next formula", () => {
  const doc = layout("$\\unknowncmd{x}$ and $\\sqrt{x}$", 520);
  assert.equal(doc.errors, 1);
  assert.equal(doc.count, 1);
  assert.ok(doc.png().length > 1000);
});
test("plugin Stop command to viewer, retention and clearing", (t) => {
  const home = fs.mkdtempSync(join(require("node:os").tmpdir(), "latex-test-"));
  t.after(() => fs.rmSync(home, { recursive: true, force: true }));
  const root = join(__dirname, "../plugins/latex");
  const env = { ...process.env, HOME: home, PLUGIN_ROOT: root };
  const command = require("../plugins/latex/hooks/hooks.json").hooks.Stop[0]
    .hooks[0].command;
  const send = (message) =>
    execFileSync("/bin/sh", ["-c", command], {
      env,
      input: JSON.stringify({ last_assistant_message: message }),
    });
  const dir = join(home, ".cache/codex-latex");
  send("plain");
  assert.ok(!fs.existsSync(dir));
  for (let i = 0; i < 13; i++) send("$x^" + i + "$");
  const files = fs.readdirSync(dir);
  assert.equal(files.length, 12);
  assert.equal(fs.statSync(join(dir, files[0])).mode & 0o777, 0o600);
  const cli = join(__dirname, "../src/cli.cjs");
  const png = execFileSync(process.execPath, [cli, "--png", "-"], { env });
  assert.equal(png.subarray(1, 4).toString(), "PNG");
  execFileSync(process.execPath, [cli, "--clear"], { env });
  assert.equal(fs.readdirSync(dir).length, 0);
});
