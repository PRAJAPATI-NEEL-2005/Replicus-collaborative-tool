// One browser tab's connection to a room. React reads its state through subscribe() and getState().
import * as Y from "yjs";
import { Awareness, applyAwarenessUpdate, encodeAwarenessUpdate, modifyAwarenessUpdate, removeAwarenessStates } from "y-protocols/awareness";
import { connectSocket } from "../socket";
import { api } from "../api";
import { colorOf } from "./colors";
import { isValidFileName, LANGUAGES, languageOf } from "../shared/languages";
import Actions from "../Actions";

const REMOTE = "remote";
const SHARED = "shared";

const cursorUser = ({ id, name }) => ({ id, name, color: colorOf(id), colorLight: `${colorOf(id)}33` });

const newId = () => [...crypto.getRandomValues(new Uint8Array(6))].map((b) => b.toString(16).padStart(2, "0")).join("");

// One open document, with its files, cursors and undo history
class Session {
  constructor(owner, user) {
    this.owner = owner;
    this.doc = new Y.Doc();
    this.files = this.doc.getMap("files");
    this.stdin = this.doc.getText("stdin");
    this.awareness = new Awareness(this.doc);
    this.undoManagers = new Map();
    this.awareness.setLocalStateField("user", cursorUser(user));
  }

  text(fileId) {
    const text = this.files.get(fileId)?.get("text");
    return text instanceof Y.Text ? text : null;
  }

  // Kept while switching files, so undo still works after coming back
  undoManager(key, text) {
    if (!this.undoManagers.has(key)) this.undoManagers.set(key, new Y.UndoManager(text));
    return this.undoManagers.get(key);
  }

  list() {
    return [...this.files]
      .filter(([, file]) => file instanceof Y.Map && file.get("text") instanceof Y.Text)
      .map(([id, file]) => {
        const name = String(file.get("name"));
        const language = file.get("language");
        return { id, name, language: Object.hasOwn(LANGUAGES, language) ? language : languageOf(name) };
      })
      .sort((a, b) => a.name.localeCompare(b.name));
  }

  // Everything in the files, with names that are safe and different, for exports
  contents() {
    const used = new Set();
    return this.list().map((f) => {
      const safe = isValidFileName(f.name) ? f.name : f.name.replace(/[^\w-]+/g, "_").slice(0, 80) || "file";
      let name = safe;
      for (let n = 2; used.has(name); n++) name = safe.replace(/(\.[^./]*)?$/, `-${n}$1`);
      used.add(name);
      return { ...f, name, content: this.text(f.id).toString() };
    });
  }

  destroy() {
    this.awareness.destroy();
    this.doc.destroy();
  }
}

export class RoomClient {
  constructor({ roomId, token, user, notify }) {
    Object.assign(this, { roomId, user, notify });
    this.listeners = new Set();
    this.turn = 0;
    this.unsent = false; // edits made while disconnected
    this.state = {
      status: "connecting", // connecting | online | reconnecting | closed
      problem: null, room: null, canEdit: false, session: null, files: [], fileId: null, clockOffset: 0,
      messages: [], moreMessages: false, comments: [], people: [], following: null,
      running: null, result: null, tests: null, versionsChanged: 0, notesChanged: 0,
    };

    this.socket = connectSocket(token);
    this.listen();
  }

  // ---------- State ----------

  getState = () => this.state;
  subscribe = (listener) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };
  set(part) {
    if (this.destroyed) return;
    this.state = { ...this.state, ...part };
    this.listeners.forEach((listener) => listener());
  }

  ask(event, payload) {
    return new Promise((resolve) => {
      this.socket.timeout(15000).emit(event, payload, (error, answer) => resolve(error ? { ok: false, status: 0 } : answer));
    });
  }

  // ---------- Connection ----------

  listen() {
    const { socket } = this;
    socket.on("connect", () => this.enter());
    socket.on("disconnect", (reason) => {
      this.turn += 1;
      if (this.state.status === "closed") return;
      this.set({ status: "reconnecting", running: null, people: [] });
      if (reason === "io server disconnect") socket.connect(); // the server is restarting
    });
    socket.on("connect_error", (error) => {
      if (error.message === "unauthorized") this.close("Please log in again", "Your login has expired.", { loggedOut: true });
      else if (!socket.active) this.retry = setTimeout(() => socket.connect(), 3000);
    });

    socket.on(Actions.ROOM_STATE, ({ room, canEdit }) => {
      const before = this.state.canEdit;
      this.set({ room, canEdit: this.state.status === "online" ? canEdit : this.state.canEdit, clockOffset: room.now - Date.now() });
      if (this.state.status !== "online") return;
      const { owner } = this.state.session;
      if (owner !== SHARED && !room.members.some((m) => m.userId === owner)) this.open(SHARED); // this student was removed
      else if (before !== canEdit) this.notify(canEdit ? "You can edit now" : "You can only view this now");
    });
    socket.on(Actions.ROOM_CLOSED, ({ message }) => this.close("You left the room", message));
    socket.on(Actions.PEER_JOINED, ({ name }) => this.notify(`${name} joined`));
    socket.on(Actions.PEER_LEFT, ({ name }) => this.notify(`${name} left`));

    socket.on(Actions.DOC_UPDATE, ({ update }) => {
      if (this.state.session) Y.applyUpdate(this.state.session.doc, new Uint8Array(update), REMOTE);
    });
    socket.on(Actions.DOC_REJECTED, ({ error }) => {
      if (this.reopening) return;
      this.notify(error, "error");
      this.open(this.state.session.owner, { fresh: true });
    });
    socket.on(Actions.AWARENESS_UPDATE, ({ update, from }) => {
      if (!this.state.session) return;
      try {
        const signed = modifyAwarenessUpdate(new Uint8Array(update), (state) => state && { ...state, user: cursorUser(from) });
        applyAwarenessUpdate(this.state.session.awareness, signed, REMOTE);
      } catch {
        // Not a real cursor. The server passes these on without reading them.
      }
    });
    socket.on(Actions.AWARENESS_ASK, () => this.sendCursor());
    socket.on(Actions.AWARENESS_GONE, ({ clientId }) => {
      if (this.state.session) removeAwarenessStates(this.state.session.awareness, [clientId], REMOTE);
    });

    socket.on(Actions.RUN_STATE, ({ running, name }) => this.set({ running: running ? name : null }));
    socket.on(Actions.RUN_RESULT, (result) => this.set({ result }));
    socket.on(Actions.TEST_RESULT, (tests) => this.set({ tests }));
    socket.on(Actions.RECEIVE_MESSAGE, (message) => {
      this.set({ messages: [...this.state.messages, message] });
      if (message.userId !== this.user.id) this.onMessage?.(message);
    });
    socket.on(Actions.COMMENTS_CHANGED, () => this.loadComments());
    socket.on(Actions.VERSIONS_CHANGED, () => this.set({ versionsChanged: this.state.versionsChanged + 1 }));
    socket.on(Actions.NOTES_CHANGED, () => this.set({ notesChanged: this.state.notesChanged + 1 }));
  }

  async enter() {
    const turn = (this.turn += 1);
    const joined = await this.ask(Actions.JOIN, { roomId: this.roomId });
    if (turn !== this.turn || this.destroyed) return;

    if (!joined.ok) {
      if ([403, 404].includes(joined.status)) return this.close(joined.status === 404 ? "Room not found" : "You can't open this room", joined.error);
      this.retry = setTimeout(() => this.socket.connected && turn === this.turn && this.enter(), 3000);
      return;
    }

    const { room } = joined;
    const isStudent = room.mode === "classroom" && room.role !== "host";
    this.set({ room, clockOffset: room.now - Date.now() });
    await this.open(this.state.session?.owner || (isStudent ? this.user.id : SHARED));
    this.loadMessages();
  }

  close(title, message, more) {
    this.socket.disconnect();
    this.set({ status: "closed", canEdit: false, problem: { title, message, ...more } });
  }

  // ---------- Documents ----------

  // Opens the shared document, or a student's. When reconnecting to the same one, edits made offline are kept.
  async open(owner, { fresh = false } = {}) {
    const turn = (this.turn += 1);
    const old = this.state.session;
    this.reopening = true;
    // No typing while switching. While reconnecting it's fine, as those edits are sent afterwards.
    if (fresh || old?.owner !== owner) this.set({ canEdit: false });

    const reuse = !fresh && old?.owner === owner;
    const session = reuse ? old : this.createSession(owner);
    const opened = await this.ask(Actions.DOC_OPEN, { owner, clientId: session.doc.clientID });
    if (turn !== this.turn || this.destroyed) {
      if (!reuse) session.destroy();
      return;
    }
    if (!opened.ok) {
      if (!reuse) session.destroy();
      this.reopening = false;
      if ([403, 404].includes(opened.status) && owner !== SHARED) return this.open(SHARED);
      if (this.socket.connected) this.retry = setTimeout(() => turn === this.turn && this.open(owner, { fresh }), 3000);
      return;
    }
    // Edits made offline by someone who may no longer edit can't be saved, so show the real document instead
    if (reuse && !opened.canEdit && this.unsent) {
      this.unsent = false;
      this.notify("You can only view this now, so your last changes weren't saved.", "error");
      return this.open(owner, { fresh: true });
    }

    Y.applyUpdate(session.doc, new Uint8Array(opened.update), REMOTE);
    if (opened.canEdit) {
      // Sent on every reconnect, since the last edits before a disconnect may not have arrived
      if (reuse) this.socket.emit(Actions.DOC_UPDATE, { owner, update: Y.encodeStateAsUpdate(session.doc, new Uint8Array(opened.stateVector)) });
      this.unsent = false;
    }

    this.reopening = false;
    const files = session.list();
    this.set({
      session, files, status: "online", canEdit: opened.canEdit,
      fileId: files.some((f) => f.id === this.state.fileId) ? this.state.fileId : files[0]?.id || null,
      ...(reuse ? {} : { comments: [], result: null, tests: null, running: null, following: null }),
    });
    if (!reuse) old?.destroy();
    this.showFile();
    this.updatePeople();
    this.sendCursor();
    this.loadComments();
  }

  createSession(owner) {
    const session = new Session(owner, this.user);
    const isCurrent = () => this.state.session === session;

    session.doc.on("update", (update, origin) => {
      if (origin === REMOTE) return;
      if (this.socket.connected && this.state.status === "online" && isCurrent()) this.socket.emit(Actions.DOC_UPDATE, { owner, update });
      else this.unsent = true;
    });
    session.files.observeDeep((events) => {
      if (!isCurrent() || events.every((e) => e.target instanceof Y.Text)) return;
      const files = session.list();
      const fileId = files.some((f) => f.id === this.state.fileId) ? this.state.fileId : files[0]?.id || null;
      this.set({ files, fileId });
      this.showFile();
    });
    session.awareness.on("update", (changes, origin) => {
      if (!isCurrent()) return;
      if (origin !== REMOTE) this.sendCursor();
    });
    session.awareness.on("change", () => isCurrent() && this.updatePeople());
    return session;
  }

  sendCursor() {
    const { session, status } = this.state;
    if (!session || !this.socket.connected || status !== "online" || !session.awareness.getLocalState()) return;
    this.socket.emit(Actions.AWARENESS_UPDATE, { owner: session.owner, update: encodeAwarenessUpdate(session.awareness, [session.doc.clientID]) });
  }

  // Everyone else in this document, and where they are
  updatePeople() {
    const { session, following } = this.state;
    const people = [...session.awareness.getStates()]
      .filter(([clientId, s]) => clientId !== session.doc.clientID && s.user)
      .map(([clientId, s]) => ({ clientId, ...s.user, fileId: s.fileId }));
    const target = people.find((p) => p.id === following);
    if (target?.fileId && target.fileId !== this.state.fileId && session.text(target.fileId)) this.showFile(target.fileId);
    // Moving a cursor isn't a change here, which saves redrawing the page each time
    if (JSON.stringify(people) !== JSON.stringify(this.state.people)) this.set({ people });
  }

  showFile(fileId = this.state.fileId) {
    if (fileId !== this.state.fileId) this.set({ fileId });
    this.state.session?.awareness.setLocalStateField("fileId", fileId);
  }

  selectFile(fileId) {
    this.set({ following: null });
    this.showFile(fileId);
  }

  follow(userId) {
    this.set({ following: userId });
    if (userId) this.updatePeople();
  }

  // ---------- Files ----------

  addFiles(files) {
    const { session } = this.state;
    const ids = [];
    session.doc.transact(() => {
      files.forEach(({ name, content = "", language = languageOf(name) }, i) => {
        const existing = session.list().find((f) => f.name === name);
        if (existing) {
          const text = session.text(existing.id);
          text.delete(0, text.length);
          text.insert(0, content);
          ids.push(existing.id);
          return;
        }
        const file = new Y.Map();
        const id = newId();
        file.set("name", name);
        file.set("language", language);
        file.set("created", Date.now() + i);
        file.set("text", new Y.Text(content));
        session.files.set(id, file);
        ids.push(id);
      });
    });
    this.selectFile(ids[0]);
  }

  renameFile(fileId, name) {
    const file = this.state.session.files.get(fileId);
    this.state.session.doc.transact(() => {
      if (languageOf(name) !== languageOf(file.get("name"))) file.set("language", languageOf(name));
      file.set("name", name);
    });
  }

  setLanguage(fileId, language) {
    this.state.session.files.get(fileId).set("language", language);
  }

  deleteFile(fileId) {
    this.state.session.files.delete(fileId);
  }

  // ---------- HTTP ----------

  path(rest = "") { return `/api/rooms/${encodeURIComponent(this.roomId)}${rest}`; }
  docPath(rest = "") { return this.path(`/docs/${this.state.session.owner}${rest}`); }

  // For calls that answer with the changed room
  async change(method, rest, body) {
    const { room } = await api[method](this.path(rest), body);
    if (room) this.set({ room });
  }

  async loadMessages() {
    try {
      const { messages, more } = await api.get(this.path("/messages"));
      const known = new Set(messages.map((m) => m.id));
      this.set({ messages: [...messages, ...this.state.messages.filter((m) => !known.has(m.id) && m.at > (messages[messages.length - 1]?.at || ""))], moreMessages: more });
    } catch (error) {
      this.notify(error.message, "error");
    }
  }

  async loadOlderMessages() {
    const { messages, more } = await api.get(this.path(`/messages?before=${this.state.messages[0].id}`));
    this.set({ messages: [...messages, ...this.state.messages], moreMessages: more });
  }

  async sendMessage(text) {
    const answer = await this.ask(Actions.SEND_MESSAGE, { text });
    if (!answer.ok) throw new Error(answer.error || "Your message wasn't sent. Try again.");
  }

  async loadComments() {
    const { session } = this.state;
    try {
      const { comments } = await api.get(this.docPath("/comments"));
      if (this.state.session === session) this.set({ comments });
    } catch (error) {
      if (error.status !== 403) this.notify(error.message, "error");
    }
  }

  hasUnsentWork() {
    return this.unsent && this.state.status !== "closed";
  }

  destroy() {
    this.destroyed = true;
    clearTimeout(this.retry);
    this.socket.disconnect();
    this.state.session?.destroy();
  }
}
