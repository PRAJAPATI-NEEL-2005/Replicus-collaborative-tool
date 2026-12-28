import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { Button } from "react-bootstrap";
import { Download, Printer } from "lucide-react";
import { api } from "../api";
import { DECISIONS, interviewLength, reportMarkdown } from "../lib/report";
import { download, roomPath } from "../lib/links";
import Loading from "./Loading";
import Markdown from "./Markdown";

const Report = () => {
  const { roomId } = useParams();
  const [report, setReport] = useState(null);
  const [problem, setProblem] = useState("");
  useEffect(() => { api.get(`/api/rooms/${encodeURIComponent(roomId)}/report`).then(setReport).catch((e) => setProblem(e.message)); }, [roomId]);
  useEffect(() => { if (report) document.title = `Report: ${report.name}`; return () => { document.title = "Replicus"; }; }, [report]);

  if (problem) return <div className="page d-flex flex-column align-items-center justify-content-center"><p>{problem}</p><Link to="/home">Go to my rooms</Link></div>;
  if (!report) return <Loading text="Making the report…" />;

  const { interview, brief, notes, runs, files, people } = report;
  const hosts = people.filter((p) => p.role === "host").map((p) => p.name);
  const others = people.filter((p) => p.role !== "host").map((p) => p.name);
  const best = runs.filter((r) => r.tests).reduce((top, r) => (!top || r.tests.passed / r.tests.total > top.passed / top.total ? r.tests : top), null);
  return (
    <div className="page report">
      <div className="d-flex gap-2 mb-4 no-print">
        <Link to={roomPath(roomId)} className="btn btn-sm btn-outline-secondary">Back to the room</Link>
        <Button size="sm" className="ms-auto" variant="outline-primary" onClick={() => download(`${report.name.replace(/[^\w-]+/g, "-") || "interview"}-report.md`, reportMarkdown(report), "text/markdown")}><Download size={14} className="me-1" />Markdown</Button>
        <Button size="sm" onClick={() => window.print()}><Printer size={14} className="me-1" />Print or save as PDF</Button>
      </div>
      <h1 className="h3">{report.name}</h1>
      <dl className="facts">
        <dt>Started</dt><dd>{interview.startedAt ? new Date(interview.startedAt).toLocaleString() : "Not started"}</dd>
        <dt>Length</dt><dd>{interviewLength(interview) || (interview.startedAt ? "Still running" : "None")} (planned {interview.minutes} min)</dd>
        <dt>Interviewers</dt><dd>{hosts.join(", ")}</dd>
        <dt>Others in the room</dt><dd>{others.join(", ") || "None"}</dd>
        <dt>Best test result</dt><dd>{best ? `${best.passed} of ${best.total} passed` : "Tests weren't run"}</dd>
      </dl>

      <h2 className="h5">Interviewers' notes</h2>
      {!notes.length && <p className="muted">None</p>}
      {notes.map((n) => (
        <section key={n.userId} className="card-box mb-3">
          <strong>{n.name}</strong> <span className="muted">{[n.decision && `Hire: ${DECISIONS[n.decision]}`, n.rating && `Rating: ${n.rating}/5`].filter(Boolean).join(" · ")}</span>
          <p className="pre-wrap mb-0">{n.text}</p>
        </section>
      ))}

      <h2 className="h5 mt-4">Question{brief.title && `: ${brief.title}`}</h2>
      {brief.text ? <Markdown>{brief.text}</Markdown> : <p className="muted">None</p>}

      <h2 className="h5 mt-4">Code {interview.endedAt ? "at the end" : "now"}</h2>
      {files.map((f) => <section key={f.id}><h3 className="h6">{f.name}</h3><pre className="report-code">{f.content}</pre></section>)}

      <h2 className="h5 mt-4">Runs ({runs.length})</h2>
      {runs.length > 0 && (
        <table className="table table-sm">
          <thead><tr><th>Time</th><th>Who</th><th>Language</th><th>Tests</th></tr></thead>
          <tbody>{runs.map((r, i) => <tr key={i}><td>{new Date(r.at).toLocaleTimeString()}</td><td>{r.name}</td><td>{r.language}</td><td>{r.tests ? `${r.tests.passed}/${r.tests.total}` : "–"}</td></tr>)}</tbody>
        </table>
      )}
    </div>
  );
};

export default Report;
