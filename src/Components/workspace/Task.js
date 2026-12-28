import { useContext, useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { Button, Form } from "react-bootstrap";
import { FileText, Lock, Star } from "lucide-react";
import { AuthContext } from "../../context/AuthContext";
import { api } from "../../api";
import { DECISIONS } from "../../lib/report";
import { BusyButton, Confirm, useAction } from "../ui";
import { useClient, useRoom } from "./useRoom";
import Brief from "./Brief";

const Task = () => {
  const room = useRoom((s) => s.room);
  const isHost = room.role === "host";
  const { state } = room.interview;
  return (
    <div className="panel-body">
      {isHost && <Controls />}
      {!isHost && state === "ended" && <p className="notice rounded">The interview is over. Your code is saved and can't be changed now.</p>}
      <Brief word="question" emptyText={isHost ? "No question yet. The candidate sees it when you start the interview." : state === "waiting" ? "The question appears here when the interviewer starts." : "The interviewer didn't write a question here."} />
      {isHost && <Notes />}
    </div>
  );
};

const Controls = () => {
  const client = useClient();
  const room = useRoom((s) => s.room);
  const { state, minutes } = room.interview;
  const [value, setValue] = useState(String(minutes));
  const [ending, setEnding] = useState(false);
  const [run, busy] = useAction();
  useEffect(() => setValue(String(minutes)), [minutes]);

  const saveMinutes = () => {
    const next = Math.round(Number(value));
    if (!(next >= 5 && next <= 480)) return setValue(String(minutes));
    if (next !== minutes) run(() => client.change("patch", "/interview", { minutes: next }));
  };
  return (
    <section className="card-box mb-3">
      {state !== "ended" && (
        <div className="d-flex align-items-center gap-2">
          <Form.Control size="sm" type="number" min={5} max={480} style={{ width: 80 }} value={value} aria-label="Length in minutes" onChange={(e) => setValue(e.target.value)} onBlur={saveMinutes} onKeyDown={(e) => e.key === "Enter" && saveMinutes()} />
          <span className="small">minutes</span>
          {state === "waiting"
            ? <BusyButton size="sm" className="ms-auto" busy={busy} onClick={() => run(() => client.change("post", "/interview/start"))}>Start interview</BusyButton>
            : <Button size="sm" variant="danger" className="ms-auto" onClick={() => setEnding(true)}>End interview</Button>}
        </div>
      )}
      {state === "waiting" && <p className="small muted mb-0 mt-2">The candidate can open the room now, but sees the question and tests only after you start. To let a colleague interview with you, make them a host in the People list.</p>}
      {state === "running" && <p className="small muted mb-0 mt-2">Change the minutes to give more time. The interview goes on until you end it.</p>}
      {state !== "waiting" && <Link to={`/report/${room.roomId}`} target="_blank" className="btn btn-sm btn-outline-primary mt-2"><FileText size={14} className="me-1" />Open report</Link>}
      <Confirm show={ending} title="End the interview?" action="End interview" onHide={() => setEnding(false)} onConfirm={() => client.change("post", "/interview/end")}>
        The candidate won't be able to change the code any more. This can't be undone.
      </Confirm>
    </section>
  );
};

// Saved while typing. Candidates can't see any of this.
const Notes = () => {
  const client = useClient();
  const { user } = useContext(AuthContext);
  const changed = useRoom((s) => s.notesChanged);
  const [mine, setMine] = useState(null);
  const [others, setOthers] = useState([]);
  const [state, setState] = useState("");
  const pending = useRef(null);
  const timer = useRef(null);

  useEffect(() => {
    let current = true;
    api.get(client.path("/notes")).then(({ notes }) => {
      if (!current) return;
      setOthers(notes.filter((n) => n.userId !== user.id));
      const { text = "", rating = null, decision = "" } = notes.find((n) => n.userId === user.id) || {};
      setMine((old) => old || { text, rating, decision });
    }).catch((error) => current && setState(error.message));
    return () => { current = false; };
  }, [client, user.id, changed]);

  const save = useRef(null);
  save.current = async () => {
    clearTimeout(timer.current);
    const body = pending.current;
    if (!body) return;
    pending.current = null;
    try {
      await api.put(client.path("/notes"), body);
      if (!pending.current) setState("Saved");
    } catch (error) {
      pending.current ||= body;
      setState(`Not saved: ${error.message}`);
      timer.current = setTimeout(() => save.current(), 5000);
    }
  };
  useEffect(() => () => { save.current(); }, []); // closing the panel saves at once

  const edit = (part) => {
    const next = { ...mine, ...part };
    setMine(next);
    pending.current = next;
    setState("Saving…");
    clearTimeout(timer.current);
    timer.current = setTimeout(() => save.current(), 800);
  };

  return (
    <section>
      <h3 className="h6 d-flex align-items-center gap-1"><Lock size={14} /> Notes <small className="muted fw-normal ms-auto" role="status">{state}</small></h3>
      <p className="small muted">Only hosts of this room can see these.</p>
      {mine && (
        <>
          <Form.Control as="textarea" rows={8} maxLength={20000} value={mine.text} onChange={(e) => edit({ text: e.target.value })} placeholder="Your notes about the candidate" aria-label="Your notes" />
          <div className="d-flex align-items-center gap-2 mt-2">
            <span className="stars" role="radiogroup" aria-label="Rating">
              {[1, 2, 3, 4, 5].map((n) => (
                <button key={n} role="radio" aria-checked={mine.rating === n} aria-label={`${n} of 5`} onClick={() => edit({ rating: mine.rating === n ? null : n })}><Star size={18} fill={mine.rating >= n ? "currentColor" : "none"} /></button>
              ))}
            </span>
            <Form.Select size="sm" value={mine.decision} onChange={(e) => edit({ decision: e.target.value })} aria-label="Hire?">
              <option value="">Hire?</option>
              {Object.entries(DECISIONS).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
            </Form.Select>
          </div>
        </>
      )}
      {others.map((n) => (
        <div key={n.userId} className="card-box mt-3">
          <strong>{n.name}</strong> <span className="small muted">{[n.rating && `${n.rating}/5`, DECISIONS[n.decision]].filter(Boolean).join(" · ")}</span>
          <p className="pre-wrap mb-0">{n.text}</p>
        </div>
      ))}
    </section>
  );
};

export default Task;
