// One renderer per interactive session. No transcripts are stored here.
const { layout } = require("./render.cjs");
const input = require("node:readline").createInterface({ input: process.stdin });
input.on("line", (line) => {
  let png = "";
  try {
    const { text, width, size } = JSON.parse(line);
    const doc = layout(text, width, size, true);
    if (doc.count && !doc.errors && doc.height <= 4000)
      png = doc.png().toString("base64");
  } catch {
    // The PTY keeps the original terminal output on any failure.
  }
  process.stdout.write(png + "\n");
});
