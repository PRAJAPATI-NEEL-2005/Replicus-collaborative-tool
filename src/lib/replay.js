import * as Y from "yjs";

const MAX_GAP = 1500;

export const fromBase64 = (text) => Uint8Array.from(atob(text), (c) => c.charCodeAt(0));
export const toBase64 = (bytes) => btoa(String.fromCharCode(...bytes));

// Plays a recording back. Long pauses are shortened to 1.5 seconds.
export class Replay {
  constructor(events) {
    this.events = events.map((e) => ({ ...e, update: fromBase64(e.update) }));
    let time = 0;
    this.times = this.events.map((e, i) => (time += i ? Math.min(MAX_GAP, Math.max(0, e.at - this.events[i - 1].at)) : 0));
    this.reset();
  }

  get length() { return this.events.length; }

  reset() {
    this.doc = new Y.Doc();
    this.position = 0; // how many events have been applied
    this.changedFile = null;
    this.doc.getMap("files").observeDeep((changes) => {
      const change = changes[changes.length - 1];
      this.changedFile = change.path[0] ?? [...change.changes.keys.keys()][0] ?? this.changedFile;
    });
  }

  seek(position) {
    if (position < this.position) this.reset();
    while (this.position < position) Y.applyUpdate(this.doc, this.events[this.position++].update);
    const last = this.events[position - 1];
    return { files: this.files(), changedFile: this.changedFile, at: last?.at, by: last?.by };
  }

  files() {
    return [...this.doc.getMap("files")]
      .filter(([, f]) => f.get("text"))
      .map(([id, f]) => ({ id, name: f.get("name"), language: f.get("language"), content: f.get("text").toString() }));
  }
}
