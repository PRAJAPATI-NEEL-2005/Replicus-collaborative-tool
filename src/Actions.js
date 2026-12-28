const Actions = {
    JOIN:'join',
    LEAVE:'leave',
    JOINED:'joined',
    DISCONNECTED:'disconnected',

    // Shared code (Yjs)
    DOC_SYNC:'doc_sync',               // full document, sent both ways on joining
    DOC_UPDATE:'doc_update',           // one edit
    AWARENESS_UPDATE:'awareness_update', // cursors and selections

    LANGUAGE_CHANGE:'language_change',
    SYNC_LANGUAGE:'sync_language',

    SEND_MESSAGE: "send_message",
RECEIVE_MESSAGE: "receive_message",

INPUT_CHANGE: "input-change",
  OUTPUT_UPDATE: "output-update",
  RUN_STATE_CHANGE: "run-state-change",

  INPUT_SYNC: "input-sync",

  CHECK_USERNAME: "check-username",

};  
module.exports = Actions;