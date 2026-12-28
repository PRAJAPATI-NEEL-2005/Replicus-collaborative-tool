const Y = require("yjs");

const DEFAULT_CODE = `// Welcome to the Replicus collaborative terminal!
// Start writing your code here.

function greet(name) {
  return "Hello, " + name + "!";
}

console.log(greet("Developer"));
`;

// The starting text is always built with the same client ID, which makes it the same edit
// every time. If the server restarts and a user reconnects with their copy, Yjs then sees
// the starting text as already present instead of adding it twice.
// If you change DEFAULT_CODE, change the client ID too, or it would clash with the old text.
const STARTING_TEXT = (() => {
  const doc = new Y.Doc();
  doc.clientID = 1;
  doc.getText("code").insert(0, DEFAULT_CODE);
  return Y.encodeStateAsUpdate(doc);
})();

const docs = new Map(); // roomId -> shared document, kept while anyone is in the room

// onUpdate(update, origin) runs for every edit that changes the document
const getRoomDoc = (roomId, onUpdate) => {
  let doc = docs.get(roomId);

  if (!doc) {
    doc = new Y.Doc();
    Y.applyUpdate(doc, STARTING_TEXT);
    doc.on("update", onUpdate);
    docs.set(roomId, doc);
  }

  return doc;
};

const deleteRoomDoc = (roomId) => {
  docs.get(roomId)?.destroy();
  docs.delete(roomId);
};

module.exports = { getRoomDoc, deleteRoomDoc };
