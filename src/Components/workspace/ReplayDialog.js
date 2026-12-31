import { useContext, useEffect, useRef, useState } from "react";
import { Alert, Button, ButtonGroup, Form, Modal, Spinner } from "react-bootstrap";
import { Pause, Play } from "lucide-react";
import { basicSetup } from "codemirror";
import { EditorState } from "@codemirror/state";
import { EditorView } from "@codemirror/view";
import { SettingsContext } from "../../context/SettingsContext";
import { api } from "../../api";
import { changesBetween } from "../../lib/diff";
import { Replay } from "../../lib/replay";
import { useClient } from "./useRoom";
import { languageSupport, layout } from "./CodeEditor";
import { themeFor } from "../../lib/editorThemes";

const ReplayDialog = ({ onHide }) => {
  const client = useClient();
  const [replay, setReplay] = useState(null);
  const [complete, setComplete] = useState(true);
  const [problem, setProblem] = useState("");
  const [frame, setFrame] = useState(null); // { position, files, at, by, fileId }
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(4);

  const show = (recording, position) => {
    const { files, changedFile, at, by } = recording.seek(position);
    setFrame({ position, files, at, by, fileId: files.some((f) => f.id === changedFile) ? changedFile : files[0]?.id });
  };

  useEffect(() => {
    api.get(client.docPath("/replay")).then((data) => {
      const recording = new Replay(data.events);
      setReplay(recording);
      setComplete(data.complete);
      show(recording, Math.min(1, recording.length));
      setPlaying(recording.length > 1);
    }).catch((e) => setProblem(e.message));
  }, [client]);

  const position = frame?.position;
  useEffect(() => {
    if (!playing || !replay) return undefined;
    if (position >= replay.length) { setPlaying(false); return undefined; }
    const wait = position ? (replay.times[position] - replay.times[position - 1]) / speed : 0;
    const timer = setTimeout(() => show(replay, position + 1), Math.max(16, wait));
    return () => clearTimeout(timer);
  }, [playing, replay, position, speed]);

  const file = frame?.files.find((f) => f.id === frame.fileId);
  return (
    <Modal show onHide={onHide} size="xl" centered>
      <Modal.Header closeButton><Modal.Title as="h5">Replay</Modal.Title></Modal.Header>
      <Modal.Body>
        {problem && <p className="text-danger mb-0">{problem}</p>}
        {!replay && !problem && <Spinner size="sm" />}
        {!complete && <Alert variant="warning" className="py-2 small">This room reached the recording limit, so the latest edits aren't in the replay.</Alert>}
        {file && (
          <>
            <div className="d-flex justify-content-between small mb-2">
              <strong>{file.name}</strong>
              <span className="muted">{frame.by || "Starting files"} · {new Date(frame.at).toLocaleString()}</span>
            </div>
            <ReplayCode key={file.id} file={file} />
          </>
        )}
        {frame && !file && <p className="muted">There were no files at this point.</p>}
        {replay && (
          <div className="d-flex align-items-center gap-3 mt-3">
            <Button size="sm" aria-label={playing ? "Pause" : "Play"} onClick={() => { if (!playing && position >= replay.length) show(replay, 1); setPlaying(!playing); }}>{playing ? <Pause size={16} /> : <Play size={16} />}</Button>
            <Form.Range min={Math.min(1, replay.length)} max={replay.length} value={position} aria-label="Position in the replay" onChange={(e) => { setPlaying(false); show(replay, Number(e.target.value)); }} />
            <ButtonGroup size="sm" aria-label="Speed">
              {[1, 4, 16].map((s) => <Button key={s} variant={speed === s ? "primary" : "outline-primary"} aria-pressed={speed === s} onClick={() => setSpeed(s)}>{s}×</Button>)}
            </ButtonGroup>
          </div>
        )}
      </Modal.Body>
    </Modal>
  );
};

const ReplayCode = ({ file }) => {
  const { theme, editorTheme, fontSize } = useContext(SettingsContext);
  const box = useRef(null);
  const view = useRef(null);
  const first = useRef({ file, theme, editorTheme, fontSize });

  useEffect(() => {
    const start = first.current;
    view.current = new EditorView({
      parent: box.current,
      state: EditorState.create({ doc: start.file.content, extensions: [
        basicSetup, layout, themeFor(start.theme, start.editorTheme), languageSupport(start.file.language), EditorState.readOnly.of(true),
        EditorView.theme({ "&": { fontSize: `${start.fontSize}px` } }), EditorView.contentAttributes.of({ "aria-label": "Code at this point" }),
      ] }),
    });
    return () => view.current.destroy();
  }, []);

  useEffect(() => {
    const changes = changesBetween(view.current.state.doc.toString(), file.content);
    if (!changes.length) return;
    view.current.dispatch({ changes, effects: EditorView.scrollIntoView(Math.min(changes[changes.length - 1].from, file.content.length), { y: "center" }) });
  }, [file.content]);

  return <div ref={box} className="replay-code" />;
};

export default ReplayDialog;
