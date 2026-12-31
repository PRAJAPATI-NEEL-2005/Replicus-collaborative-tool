import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { Button } from "react-bootstrap";
import { ArrowLeft, Download, Printer, Star } from "lucide-react";
import { api } from "../api";
import { DECISIONS, interviewLength, reportMarkdown } from "../lib/report";
import { download, roomPath } from "../lib/links";
import Loading from "./Loading";
import Markdown from "./Markdown";
import TopBar from "./TopBar";
import { Avatar, useTitle } from "./ui";

const Report = () => {
  const { roomId } = useParams();
  const [report, setReport] = useState(null);
  const [problem, setProblem] = useState("");
  useEffect(() => { api.get(`/api/rooms/${encodeURIComponent(roomId)}/report`).then(setReport).catch((e) => setProblem(e.message)); }, [roomId]);
  useTitle(report && `Report: ${report.name}`);

  if (problem) return <div className="page"><TopBar /><div className="empty" role="alert"><p>{problem}</p><Link to="/home" className="btn btn-primary">Go to my rooms</Link></div></div>;
  if (!report) return <Loading text="Making the report…" />;

  const { interview, brief, notes, runs, files, people } = report;
  const hosts = people.filter((p) => p.role === "host").map((p) => p.name);
  const others = people.filter((p) => p.role !== "host").map((p) => p.name);
  const best = runs.filter((r) => r.tests).reduce((top, r) => (!top || r.tests.passed / r.tests.total > top.passed / top.total ? r.tests : top), null);
  return (
    <div className="page">
      <TopBar />
      <main className="report">
      <div className="d-flex flex-wrap gap-2 mb-4 no-print">
        <Link to={roomPath(roomId)} className="btn btn-sm btn-outline-secondary me-auto"><ArrowLeft size={14} />Back to the room</Link>
        <Button size="sm" variant="outline-secondary" onClick={() => download(`${report.name.replace(/[^\w-]+/g, "-") || "interview"}-report.md`, reportMarkdown(report), "text/markdown")}><Download size={14} />Markdown</Button>
        <Button size="sm" onClick={() => window.print()}><Printer size={14} />Print or save as PDF</Button>
      </div>
      <p className="muted mb-1">Interview report</p>
      <h1>{report.name}</h1>
      <dl className="facts">
        <div><dt>Started</dt><dd>{interview.startedAt ? new Date(interview.startedAt).toLocaleString([], { dateStyle: "medium", timeStyle: "short" }) : "Not started"}</dd></div>
        <div><dt>Length</dt><dd>{interviewLength(interview) || (interview.startedAt ? "Still running" : "None")} (planned {interview.minutes} min)</dd></div>
        <div><dt>Interviewers</dt><dd>{hosts.join(", ")}</dd></div>
        <div><dt>Others in the room</dt><dd>{others.join(", ") || "None"}</dd></div>
        <div><dt>Best test result</dt><dd>{best ? `${best.passed} of ${best.total} passed` : "Tests weren't run"}</dd></div>
      </dl>

      <h2>Interviewers' notes</h2>
      {!notes.length && <p className="muted">None</p>}
      {notes.map((n) => (
        <section key={n.userId} className="card-box mb-3">
          <div className="d-flex flex-wrap align-items-center gap-2 mb-2">
            <Avatar id={n.userId} name={n.name} size={28} /><strong>{n.name}</strong>
            {n.rating && <span className="rating" role="img" aria-label={`Rating: ${n.rating} of 5`}>{[1, 2, 3, 4, 5].map((s) => <Star key={s} size={15} fill={s <= n.rating ? "currentColor" : "none"} />)}</span>}
            {n.decision && <span className="tag">Hire: {DECISIONS[n.decision]}</span>}
          </div>
          <p className="pre-wrap mb-0">{n.text}</p>
        </section>
      ))}

      <h2>Question{brief.title && `: ${brief.title}`}</h2>
      {brief.text ? <Markdown>{brief.text}</Markdown> : <p className="muted">None</p>}

      <h2>Code {interview.endedAt ? "at the end" : "now"}</h2>
      {files.map((f) => <section key={f.id} className="report-file"><h3>{f.name}</h3><pre className="report-code">{f.content}</pre></section>)}

      <h2>Runs ({runs.length})</h2>
      {runs.length > 0 && (
        <table className="table table-sm">
          <thead><tr><th>Time</th><th>Who</th><th>Language</th><th>Tests</th></tr></thead>
          <tbody>{runs.map((r, i) => <tr key={i}><td>{new Date(r.at).toLocaleTimeString()}</td><td>{r.name}</td><td>{r.language}</td><td>{r.tests ? `${r.tests.passed}/${r.tests.total}` : "–"}</td></tr>)}</tbody>
        </table>
      )}
      </main>
    </div>
  );
};

export default Report;
