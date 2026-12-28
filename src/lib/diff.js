import diff from "fast-diff";

// Compares two texts line by line: [{ kind: "same" | "added" | "removed", text }]
export const lineDiff = (before, after) => {
  const codes = new Map();
  const lines = [];
  const encode = (text) =>
    text.split("\n").map((line) => {
      if (!codes.has(line)) {
        // Skips the surrogate range, which isn't valid on its own
        const n = lines.push(line) - 1;
        codes.set(line, String.fromCharCode(n < 0xd7ff ? n + 1 : n + 0x801));
      }
      return codes.get(line);
    }).join("");
  const byCode = (a, b) => {
    const back = new Map([...codes].map(([line, code]) => [code, line]));
    return diff(a, b).flatMap(([kind, part]) =>
      [...part].map((code) => ({ kind: kind === diff.EQUAL ? "same" : kind === diff.INSERT ? "added" : "removed", text: back.get(code) })));
  };
  return byCode(encode(before), encode(after));
};

// Hides long unchanged parts, leaving `context` lines around each change
export const collapse = (rows, context = 3) => {
  const near = rows.map((_, i) => rows.slice(Math.max(0, i - context), i + context + 1).some((r) => r.kind !== "same"));
  const out = [];
  rows.forEach((row, i) => {
    if (near[i]) out.push(row);
    else if (out[out.length - 1]?.kind === "gap") out[out.length - 1].count += 1;
    else out.push({ kind: "gap", count: 1 });
  });
  return out;
};

// The smallest edits that turn one text into another, for CodeMirror
export const changesBetween = (before, after) => {
  if (before === after) return [];
  if (before.length + after.length > 200000) return [{ from: 0, to: before.length, insert: after }];
  const changes = [];
  let at = 0;
  for (const [kind, part] of diff(before, after)) {
    if (kind === diff.INSERT) changes.push({ from: at, insert: part });
    else {
      if (kind === diff.DELETE) changes.push({ from: at, to: at + part.length });
      at += part.length;
    }
  }
  return changes;
};
