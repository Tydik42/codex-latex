const { spawnSync } = require("node:child_process");
const match = spawnSync(
  "fc-match",
  ["-f", "%{family[0]}\n%{file}", "monospace"],
  { encoding: "utf8" },
);
const [family, file] = match.stdout?.trim().split("\n") || [];
const font = file
  ? { loadSystemFonts: false, fontFiles: [file], defaultFontFamily: family }
  : {};
const md = require("markdown-it")();
const { mathjax } = require("mathjax-full/js/mathjax.js");
const { TeX } = require("mathjax-full/js/input/tex.js");
const { SVG } = require("mathjax-full/js/output/svg.js");
const { AllPackages } = require("mathjax-full/js/input/tex/AllPackages.js");
const adaptor =
  require("mathjax-full/js/adaptors/liteAdaptor.js").liteAdaptor();
require("mathjax-full/js/handlers/html.js").RegisterHTMLHandler(adaptor);
const { Resvg } = require("@resvg/resvg-js");

// Let Markdown consume escapes and code spans normally outside math.
md.inline.ruler.before("escape", "math", (state, silent) => {
  const { src, pos, posMax } = state;
  const pair = src.slice(pos, pos + 2);
  let open = pair,
    close,
    env;
  if (pair === "\\(") close = "\\)";
  else if (pair === "\\[") close = "\\]";
  else if (pair === "$$") close = "$$";
  else if (src[pos] === "$" && !/\s/.test(src[pos + 1])) open = close = "$";
  else if (pair === "\\b") {
    env =
      /^\\begin\{((?:align|equation|gather|multline|cases|[pbvBV]?matrix|aligned)\*?)\}/.exec(
        src.slice(pos),
      );
    if (!env) return false;
    open = env[0];
    close = "\\end{" + env[1] + "}";
  } else return false;
  const start = pos + open.length;
  let end = start;
  while ((end = src.indexOf(close, end)) >= 0 && end + close.length <= posMax) {
    let i = end;
    while (i > start && src[i - 1] === "\\") i--;
    if ((end - i) % 2) {
      end += close.length;
      continue;
    }
    const body = src.slice(start, end);
    if (
      !body.trim() ||
      (open === "$" && (/\s$|\n/.test(body) || /\d/.test(src[end + 1])))
    )
      return false;
    state.pos = end + close.length;
    if (!silent) {
      const t = state.push("math", "", 0);
      t.content = env ? src.slice(pos, state.pos) : body;
      t.block = open !== "$" && open !== "\\(";
    }
    return true;
  }
  return false;
});

function parts(text) {
  const out = [];
  const newline = () => out.push({ break: true });
  for (const token of md.parse(text, {})) {
    if (token.type === "inline") {
      for (const t of token.children) {
        if (t.type === "math") out.push({ tex: t.content, display: t.block });
        else if (t.type.endsWith("break")) newline();
        else if (t.content)
          out.push({ text: t.content, code: t.type === "code_inline" });
      }
      newline();
    } else if (token.type === "fence" || token.type === "code_block") {
      if (/^(math|latex|tex)$/i.test(token.info.trim()))
        out.push({ tex: token.content, display: true });
      else out.push({ text: token.content, code: true });
      newline();
    } else if (token.type === "list_item_open") out.push({ text: "• " });
  }
  return out;
}

function engine() {
  const blocked = [
    "html",
    "action",
    "noerrors",
    "noundefined",
    "configmacros",
    "setoptions",
    "require",
    "autoload",
  ];
  const input = new TeX({
    packages: AllPackages.filter((p) => !blocked.includes(p)),
    maxBuffer: 16384,
    maxMacros: 1000,
    formatError: (_, err) => {
      throw err;
    },
  });
  return mathjax.document("", {
    InputJax: input,
    OutputJax: new SVG({ fontCache: "none" }),
  });
}

function formula(doc, tex, display, size, width) {
  const svg = adaptor.firstChild(doc.convert(tex, { display }));
  const [x, y, w, h] = adaptor
    .getAttribute(svg, "viewBox")
    .split(/\s+/)
    .map(Number);
  if (!(w > 0 && h > 0)) throw new Error("Empty math");
  const scale = Math.min(size / 1000, width / w);
  const body = adaptor.innerHTML(svg).replaceAll("currentColor", "#a7f3d0");
  return {
    w: w * scale,
    up: -y * scale,
    down: (h + y) * scale,
    draw: (left, base) =>
      '<g transform="translate(' +
      left +
      " " +
      base +
      ") scale(" +
      scale +
      ") translate(" +
      -x +
      ' 0)">' +
      body +
      "</g>",
  };
}

function escapeXML(s) {
  return s
    .replace(/[\x00-\x1f]/g, " ")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
}

function layout(text, width, size = 21, compact = false) {
  const doc = engine(),
    rows = [];
  const margin = compact ? 3 : Math.min(24, width / 12),
    max = width - 2 * margin;
  const step = size * 0.6;
  let line = [],
    used = 0,
    top = margin,
    count = 0,
    errors = 0;
  function flush(center = false) {
    if (!line.length) return;
    const up = Math.max(size, ...line.map((b) => b.up));
    const down = Math.max(size * 0.3, ...line.map((b) => b.down));
    let left = center ? (width - used) / 2 : margin;
    if (center) top += size * 0.4;
    const svg = line
      .map((b) => {
        const result = b.draw(left, top + up);
        left += b.w;
        return result;
      })
      .join("");
    rows.push({ top, bottom: top + up + down, svg });
    top += up + down + size * (center ? 0.95 : 0.35);
    line = [];
    used = 0;
  }
  function push(box) {
    if (used + box.w > max) flush();
    line.push(box);
    used += box.w;
  }
  function prose(str, color) {
    for (let word of str.split(/(\n|[^\S\n]+)/)) {
      if (word === "\n") {
        flush();
        continue;
      }
      if (!word) continue;
      const chars = Array.from(word);
      const n = Math.max(1, Math.floor(max / step));
      for (let i = 0; i < chars.length; i += n) {
        const chunk = chars.slice(i, i + n).join("");
        if (!chunk.trim() && (!used || used + chunk.length * step > max))
          continue;
        push({
          w: chunk.length * step,
          up: size,
          down: size * 0.3,
          draw: (x, y) =>
            '<text x="' +
            x +
            '" y="' +
            y +
            '" font-size="' +
            size +
            '" fill="' +
            color +
            '">' +
            escapeXML(chunk) +
            "</text>",
        });
      }
    }
  }
  for (const p of parts(text)) {
    if (p.break) flush();
    else if (p.tex !== undefined) {
      if (p.display) flush();
      try {
        push(
          formula(doc, p.tex, p.display, size * (p.display ? 1.5 : 1.2), max),
        );
        count++;
      } catch {
        errors++;
        prose(p.tex, "#fda4af");
      }
      if (p.display) flush(true);
    } else prose(p.text, p.code ? "#93c5fd" : "#e2e8f0");
  }
  flush();
  return {
    height: Math.ceil(top + margin),
    count,
    errors,
    png(offset = 0, height = Math.ceil(top + margin)) {
      if (height * width > 32000000) throw new Error("Image too large");
      const content = rows
        .filter((r) => r.bottom >= offset && r.top < offset + height)
        .map((r) => r.svg)
        .join("");
      const svg =
        '<svg xmlns="http://www.w3.org/2000/svg" width="' +
        width +
        '" height="' +
        height +
        '" font-family="' +
        escapeXML(family || "monospace") +
        '" xml:space="preserve"><g transform="translate(0 ' +
        -offset +
        ')">' +
        content +
        "</g></svg>";
      return new Resvg(svg, { background: compact ? "transparent" : "#111827", font }).render().asPng();
    },
  };
}
module.exports = { layout, parts };
