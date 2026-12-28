// Socket events, shared by the server and the client
const Actions = {
  // Room
  JOIN: "join",
  ROOM_STATE: "room_state", // everything this user may see about the room, sent on every change
  ROOM_CLOSED: "room_closed", // deleted, or this user was removed
  PEER_JOINED: "peer_joined",
  PEER_LEFT: "peer_left",

  // Shared documents (Yjs). A room has a "shared" document, and in a classroom one per student.
  DOC_OPEN: "doc_open",
  DOC_UPDATE: "doc_update",
  DOC_REJECTED: "doc_rejected", // the edit was refused, so the client must load the document again
  AWARENESS_UPDATE: "awareness_update", // cursors and selections
  AWARENESS_ASK: "awareness_ask", // someone opened the document and needs everyone's cursor
  AWARENESS_GONE: "awareness_gone",

  // Running code
  RUN_STATE: "run_state",
  RUN_RESULT: "run_result",
  TEST_RESULT: "test_result",

  // Chat
  SEND_MESSAGE: "send_message",
  RECEIVE_MESSAGE: "receive_message",

  // Sent when something changed that the client loads over HTTP
  COMMENTS_CHANGED: "comments_changed",
  VERSIONS_CHANGED: "versions_changed",
  NOTES_CHANGED: "notes_changed",
};

module.exports = Actions;
