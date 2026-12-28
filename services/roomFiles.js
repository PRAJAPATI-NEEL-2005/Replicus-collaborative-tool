// Reads and writes the files inside a room's Yjs document:
// files: { <id>: { name, language, created, text } }, plus the program input in "stdin"
const crypto = require("crypto");
const Y = require("yjs");
const diff = require("fast-diff");

const newId = () => crypto.randomBytes(6).toString("hex");

const readFiles = (doc) =>
  [...doc.getMap("files")]
    .filter(([, file]) => file instanceof Y.Map && file.get("text") instanceof Y.Text)
    .sort(([, a], [, b]) => (a.get("created") || 0) - (b.get("created") || 0))
    .map(([id, file]) => ({
      id,
      name: String(file.get("name")),
      language: String(file.get("language")),
      content: file.get("text").toString(),
    }));

const addFile = (doc, { id = newId(), name, language, content }, created = Date.now()) => {
  const file = new Y.Map();
  file.set("name", name);
  file.set("language", language);
  file.set("created", created);
  file.set("text", new Y.Text(content));
  doc.getMap("files").set(id, file);
};

// Changes only the parts that differ, so cursors and comments elsewhere stay in place
const setText = (text, content) => {
  const before = text.toString();
  // Comparing very long texts would hold up the server, so replace those whole
  const changes = before.length + content.length > 200000 && before !== content
    ? [[diff.DELETE, before], [diff.INSERT, content]]
    : diff(before, content);
  let index = 0;
  for (const [kind, part] of changes) {
    if (kind === diff.EQUAL) index += part.length;
    else if (kind === diff.DELETE) text.delete(index, part.length);
    else {
      text.insert(index, part);
      index += part.length;
    }
  }
};

// Makes the document contain exactly these files
const replaceFiles = (doc, files, origin) => {
  doc.transact(() => {
    const map = doc.getMap("files");
    const keep = new Set(files.map((f) => f.id));
    [...map.keys()].filter((id) => !keep.has(id)).forEach((id) => map.delete(id));

    files.forEach((file, i) => {
      const current = map.get(file.id);
      if (!(current instanceof Y.Map) || !(current.get("text") instanceof Y.Text)) return addFile(doc, file, i);
      if (current.get("name") !== file.name) current.set("name", file.name);
      if (current.get("language") !== file.language) current.set("language", file.language);
      setText(current.get("text"), file.content);
    });
  }, origin);
};

module.exports = { readFiles, addFile, replaceFiles, newId };
