const fs = require("node:fs");
const path = require("node:path");
const os = require("node:os");
const { randomUUID } = require("node:crypto");

const dir = path.join(os.homedir(), ".cache", "codex-latex");
function entries() {
  if (!fs.existsSync(dir)) return [];
  return fs
    .readdirSync(dir)
    .filter((f) => /^\d{13}-[a-f0-9-]{36}\.json$/.test(f))
    .sort()
    .reverse()
    .map((f) => path.join(dir, f));
}

function save({ last_assistant_message: text }) {
  if (
    typeof text !== "string" ||
    text.length > 200000 ||
    !/\\(?:\[|\(|begin\{)|\$[^\n]*\$|```(?:math|latex|tex)\b/i.test(text)
  )
    return;
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  const file = path.join(dir, Date.now() + "-" + randomUUID());
  fs.writeFileSync(file, JSON.stringify({ text }), { mode: 0o600, flag: "wx" });
  fs.renameSync(file, file + ".json");
  for (const old of entries().slice(12)) fs.rmSync(old, { force: true });
}

if (require.main === module) {
  try {
    save(JSON.parse(fs.readFileSync(0, "utf8")));
  } catch (err) {
    console.error("codex-latex:", err.code || "invalid hook input");
  }
  console.log("{}");
}
module.exports = { entries, save };
