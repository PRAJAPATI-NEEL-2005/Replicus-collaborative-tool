import { useEffect, useRef, useState } from "react";
import { Button, Form } from "react-bootstrap";
import { Square } from "lucide-react";
import toast from "react-hot-toast";
import { api } from "../../api";
import Markdown from "../Markdown";
import { useClient, useRoom } from "./useRoom";

const TASKS = { explain: "Explain the output", hint: "Give me a hint", review: "Review the code" };

const Ai = ({ file }) => {
  const client = useClient();
  const owner = useRoom((s) => s.session.owner);
  const result = useRoom((s) => s.result);
  const [answers, setAnswers] = useState([]); // newest last: { id, title, text, busy }
  const [question, setQuestion] = useState("");
  const abort = useRef(null);
  const end = useRef(null);
  const busy = answers.some((a) => a.busy);
  useEffect(() => () => abort.current?.abort(), []);
  useEffect(() => { end.current?.scrollIntoView({ block: "nearest" }); }, [answers.length]);

  const ask = async (task, title) => {
    const id = Date.now();
    const edit = (change) => setAnswers((all) => all.map((a) => (a.id === id ? change(a) : a)));
    setAnswers((all) => [...all, { id, title, text: "", busy: true }]);
    abort.current = new AbortController();
    try {
      const body = { task, fileId: file.id, output: (result?.output || "").slice(0, 100000), question: task === "ask" ? question : "" };
      if (task === "ask") setQuestion("");
      await api.stream(`/api/ai/rooms/${encodeURIComponent(client.roomId)}/docs/${owner}`, body, (part) => edit((a) => ({ ...a, text: a.text + part })), abort.current.signal);
      edit((a) => ({ ...a, busy: false }));
    } catch (error) {
      if (error.name === "AbortError") return edit((a) => ({ ...a, busy: false, text: a.text || "Stopped." }));
      if (task === "ask") setQuestion((now) => now || title);
      setAnswers((all) => all.filter((a) => a.id !== id || a.text).map((a) => (a.id === id ? { ...a, busy: false } : a)));
      toast.error(error.message);
    }
  };

  if (!file) return <div className="panel-body muted">Open a file first.</div>;
  return (
    <>
      <div className="panel-body">
        <p className="small muted">Only you see these answers. They can be wrong, so check them. The open file, its latest output and your question are sent to Anthropic, which runs the AI.</p>
        <div className="d-grid gap-2 mb-3">
          {Object.entries(TASKS).map(([id, label]) => <Button key={id} size="sm" variant="outline-primary" disabled={busy} onClick={() => ask(id, `${label} (${file.name})`)}>{label}</Button>)}
        </div>
        {answers.map((a) => (
          <article key={a.id} className="card-box mb-3" aria-busy={a.busy}>
            <strong className="small d-block mb-2">{a.title}</strong>
            {a.text ? <Markdown>{a.text}</Markdown> : <span className="muted">Thinking…</span>}
            {a.busy && <Button size="sm" variant="outline-secondary" onClick={() => abort.current.abort()}><Square size={12} className="me-1" />Stop</Button>}
          </article>
        ))}
        <div ref={end} />
      </div>
      <form className="composer" onSubmit={(e) => { e.preventDefault(); if (question.trim() && !busy) ask("ask", question.trim()); }}>
        <Form.Control as="textarea" rows={2} maxLength={2000} value={question} onChange={(e) => setQuestion(e.target.value)} placeholder="Ask about this file" aria-label="Question"
          onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); e.currentTarget.form.requestSubmit(); } }} />
        <Button size="sm" type="submit" disabled={busy || !question.trim()}>Ask</Button>
      </form>
    </>
  );
};

export default Ai;
