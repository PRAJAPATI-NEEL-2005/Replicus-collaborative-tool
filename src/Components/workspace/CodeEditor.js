import { forwardRef, useContext, useEffect, useImperativeHandle, useRef, useState } from "react";
import * as Y from "yjs";
import { basicSetup } from "codemirror";
import { EditorView, GutterMarker, gutter, keymap, placeholder as placeholderText } from "@codemirror/view";
import { Compartment, EditorState, RangeSet, StateEffect, StateField } from "@codemirror/state";
import { indentWithTab } from "@codemirror/commands";
import { indentRange, indentUnit } from "@codemirror/language";
import { yCollab, yUndoManagerKeymap } from "y-codemirror.next";
import { javascript } from "@codemirror/lang-javascript";
import { python } from "@codemirror/lang-python";
import { java } from "@codemirror/lang-java";
import { cpp } from "@codemirror/lang-cpp";
import { html } from "@codemirror/lang-html";
import { css } from "@codemirror/lang-css";
import { sql } from "@codemirror/lang-sql";
import { php } from "@codemirror/lang-php";
import { json } from "@codemirror/lang-json";
import { xml } from "@codemirror/lang-xml";
import { SettingsContext } from "../../context/SettingsContext";
import { fromBase64, toBase64 } from "../../lib/replay";
import { changesBetween } from "../../lib/diff";
import { formatCode, usesIndent } from "../../lib/format";
import { themeFor } from "../../lib/editorThemes";
import { indentSize } from "../../lib/indent";

const SUPPORT = {
  javascript: () => javascript({ jsx: true }), typescript: () => javascript({ jsx: true, typescript: true }), python, java, cpp, c: cpp,
  html, css, json, xml, sql, php,
};
const languageSupport = (language) => (Object.hasOwn(SUPPORT, language) ? SUPPORT[language]() : []);

const layout = EditorView.theme({
  "&": { height: "100%" },
  "&.cm-focused": { outline: "none" },
  ".cm-scroller": { overflow: "auto", fontFamily: "'JetBrains Mono', 'Fira Code', Consolas, monospace" },
  ".cm-content": { paddingTop: "16px" }, // room for the name above a cursor on the first line
  // Always show whose cursor it is, not only on hover
  ".cm-ySelectionInfo": { opacity: 1, padding: "1px 5px", borderRadius: "4px", fontSize: "10px", fontWeight: "600", fontFamily: "inherit" },
  ".cm-comments": { width: "18px" },
  ".cm-comment-mark": { display: "block", width: "12px", height: "12px", margin: "0.3em auto 0", padding: 0, border: 0, borderRadius: "50% 50% 50% 2px", background: "var(--action)", cursor: "pointer" },
});

const sizeFor = (size) => EditorView.theme({ "&": { fontSize: `${size}px` } });
const indentFor = (size) => [indentUnit.of(" ".repeat(size)), EditorState.tabSize.of(size)];
export { languageSupport, layout };

// ---------- Comment marks beside the line numbers ----------

class CommentMark extends GutterMarker {
  constructor(ids) {
    super();
    this.ids = ids;
  }
  eq(other) { return other.ids.join() === this.ids.join(); }
  toDOM() {
    const mark = document.createElement("button");
    mark.className = "cm-comment-mark";
    mark.title = this.ids.length > 1 ? `${this.ids.length} comments` : "1 comment";
    mark.setAttribute("aria-label", mark.title);
    return mark;
  }
}

const setMarks = StateEffect.define();
const marks = StateField.define({
  create: () => RangeSet.empty,
  update: (value, tr) => {
    let next = value.map(tr.changes);
    for (const effect of tr.effects) if (effect.is(setMarks)) next = effect.value;
    return next;
  },
});

// Finds the position of a comment, which moves along with its line
export const commentPosition = (session, comment) => {
  try {
    const position = Y.createAbsolutePositionFromRelativePosition(Y.decodeRelativePosition(fromBase64(comment.anchor)), session.doc);
    return position?.type === session.text(comment.fileId) ? position.index : null;
  } catch {
    return null;
  }
};

const markSet = (state, session, comments, fileId) => {
  const byLine = new Map();
  comments.filter((c) => c.fileId === fileId && !c.resolved).forEach((c) => {
    const index = commentPosition(session, c);
    if (index === null) return;
    const { from } = state.doc.lineAt(Math.min(index, state.doc.length));
    byLine.set(from, [...(byLine.get(from) || []), c.id]);
  });
  return RangeSet.of([...byLine].map(([from, ids]) => new CommentMark(ids).range(from)), true);
};

// ---------- Typing sound ----------

let audio;
const tap = () => {
  audio ??= new (window.AudioContext || window.webkitAudioContext)();
  if (audio.state === "suspended") audio.resume();
  const osc = audio.createOscillator();
  const gain = audio.createGain();
  osc.connect(gain).connect(audio.destination);
  osc.type = "square";
  osc.frequency.setValueAtTime(800, audio.currentTime);
  osc.frequency.exponentialRampToValueAtTime(100, audio.currentTime + 0.02);
  gain.gain.setValueAtTime(0.4, audio.currentTime);
  gain.gain.exponentialRampToValueAtTime(0.001, audio.currentTime + 0.04);
  osc.start();
  osc.stop(audio.currentTime + 0.05);
};

// ---------- Editor ----------

const cursorOf = (state) => {
  const { head, from, to } = state.selection.main;
  const line = state.doc.lineAt(head);
  return { line: line.number, column: head - line.from + 1, selected: to - from };
};

// Edits one shared text. Mount it again (with a new key) to edit another one.
const CodeEditor = forwardRef(function CodeEditor({
  session, text, undoKey, fileId, language, canEdit, comments, onCommentClick, following, onStopFollowing, onCursor, label, small, placeholder,
}, ref) {
  const { theme, editorTheme, fontSize, tabSize, wrap, sound } = useContext(SettingsContext);
  const box = useRef(null);
  const view = useRef(null);
  const [parts] = useState(() => ({ language: new Compartment(), theme: new Compartment(), size: new Compartment(), edit: new Compartment(), wrap: new Compartment(), indent: new Compartment() }));
  const latest = useRef({});
  latest.current = { onCommentClick, onStopFollowing, onCursor, sound, following };

  // Undo comes from Yjs, which doesn't know about read only, so it has to be turned off as well
  const editable = (on) => [
    EditorState.readOnly.of(!on),
    keymap.of(on ? yUndoManagerKeymap : yUndoManagerKeymap.map((binding) => ({ ...binding, run: () => true }))),
  ];

  useEffect(() => {
    const created = new EditorView({
      parent: box.current,
      state: EditorState.create({
        doc: text.toString(),
        extensions: [
          // Before basicSetup, so that undo only takes back this person's own edits
          parts.edit.of([]),
          yCollab(text, small ? null : session.awareness, { undoManager: session.undoManager(undoKey, text) }),
          fileId ? [marks, gutter({
            class: "cm-comments",
            markers: (v) => v.state.field(marks),
            domEventHandlers: {
              click: (v, line) => {
                let ids;
                v.state.field(marks).between(line.from, line.from, (from, to, mark) => { ids = mark.ids; });
                if (ids) latest.current.onCommentClick?.(ids[0]);
                return Boolean(ids);
              },
            },
          })] : [],
          parts.wrap.of([]), parts.indent.of([]),
          small ? [] : keymap.of([indentWithTab]),
          EditorView.updateListener.of((update) => {
            if (!latest.current.onCursor || !(update.selectionSet || update.docChanged)) return;
            latest.current.onCursor(cursorOf(update.state));
          }),
          basicSetup,
          layout,
          placeholder ? placeholderText(placeholder) : [],
          EditorView.contentAttributes.of({ "aria-label": label }),
          parts.language.of([]), parts.theme.of([]), parts.size.of([]),
          EditorView.domEventHandlers({
            keydown: () => { if (latest.current.sound) tap(); },
            pointerdown: () => { if (latest.current.following) latest.current.onStopFollowing?.(); },
          }),
        ],
      }),
    });
    view.current = created;
    latest.current.onCursor?.(cursorOf(created.state));
    return () => {
      created.destroy();
      view.current = null;
    };
    // The key of this component changes with these, so they never change while it's mounted
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    view.current.dispatch({ effects: [
      parts.language.reconfigure(languageSupport(language)),
      parts.theme.reconfigure(themeFor(theme, editorTheme)),
      parts.wrap.reconfigure(small || wrap ? EditorView.lineWrapping : []),
      parts.indent.reconfigure(indentFor(indentSize(tabSize, language))),
      parts.size.reconfigure(sizeFor(small ? fontSize - 1 : fontSize)),
      parts.edit.reconfigure(editable(canEdit)),
    ] });
  }, [parts, language, theme, editorTheme, fontSize, tabSize, wrap, canEdit, small]);

  useEffect(() => {
    if (fileId && comments) view.current.dispatch({ effects: setMarks.of(markSet(view.current.state, session, comments, fileId)) });
  }, [session, comments, fileId]);

  // Keep the cursor of the person being followed in view
  useEffect(() => {
    if (!following || !fileId) return undefined;
    const { awareness, doc } = session;
    let last = null;
    const show = () => {
      const state = [...awareness.getStates()].find(([id, s]) => id !== doc.clientID && s.user?.id === following)?.[1];
      if (!state?.cursor || !view.current) return;
      const position = Y.createAbsolutePositionFromRelativePosition(Y.createRelativePositionFromJSON(state.cursor.head), doc);
      if (position?.type !== text || position.index === last) return;
      last = position.index;
      view.current.dispatch({ effects: EditorView.scrollIntoView(Math.min(last, view.current.state.doc.length), { y: "center" }) });
    };
    show();
    awareness.on("change", show);
    return () => awareness.off("change", show);
  }, [following, fileId, session, text]);

  useImperativeHandle(ref, () => ({
    focus: () => view.current?.focus(),
    // The line the cursor is on, for a new comment
    currentLine: () => {
      const { state } = view.current;
      const line = state.doc.lineAt(state.selection.main.head);
      return {
        number: line.number,
        quote: line.text.trim().slice(0, 200),
        anchor: toBase64(Y.encodeRelativePosition(Y.createRelativePositionFromTypeIndex(text, line.from))),
      };
    },
    show: (index) => {
      const at = Math.min(index, view.current.state.doc.length);
      view.current.dispatch({ selection: { anchor: at }, effects: EditorView.scrollIntoView(at, { y: "center" }) });
      view.current.focus();
    },
    format: async () => {
      const before = view.current.state.doc.toString();
      if (usesIndent(language)) {
        const changes = indentRange(view.current.state, 0, view.current.state.doc.length);
        if (!changes.empty) view.current.dispatch({ changes, userEvent: "format" });
        return;
      }
      const after = await formatCode(language, before);
      // Someone may have typed while the formatter was loading
      if (!view.current) return;
      if (view.current.state.doc.toString() !== before) throw new Error("The file changed while it was being formatted. Try again.");
      view.current.dispatch({ changes: changesBetween(before, after), userEvent: "format" });
    },
  }), [language, text]);

  return <div ref={box} className="code-editor" />;
});

export default CodeEditor;
