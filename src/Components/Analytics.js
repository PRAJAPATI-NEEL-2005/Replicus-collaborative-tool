import { useCallback, useEffect, useState } from "react";
import { Button, Form, Offcanvas, Spinner } from "react-bootstrap";
import { MessageSquare, Play, RefreshCw, Search, Users, LayoutGrid } from "lucide-react";
import { api } from "../api";
import { useAction, Avatar, IconButton, useTitle } from "./ui";
import TopBar from "./TopBar";
import "./analytics.css";

const get = (path) => api.get(`/api/analytics${path}`);
const TABS = { overview: "Overview", rooms: "Rooms", sessions: "Sessions" };
const PAGE = 50;

const Analytics = () => {
  const [data, setData] = useState(null);
  const [problem, setProblem] = useState("");
  const [tab, setTab] = useState("overview");
  const [roomId, setRoomId] = useState(null);
  const [run, busy] = useAction();
  useTitle("Analytics");

  const fetchAll = useCallback(async () => {
    const [totals, joins, messages, runs, sessions] = await Promise.all(["/overview", "/rooms/joins", "/rooms/volume", "/rooms/code-runs", "/recent-sessions"].map(get));
    setProblem("");
    setData({ totals, joins, messages, runs, sessions });
  }, []);
  const start = useCallback(() => fetchAll().catch((e) => setProblem(e.message)), [fetchAll]);
  useEffect(() => { start(); }, [start]);

  return (
    <div className="page">
      <TopBar />
      <main className="wrap analytics">
        <div className="d-flex flex-wrap align-items-center gap-3 mb-4">
          <h1 className="me-auto mb-0">Analytics</h1>
          <div className="segments" role="group" aria-label="What to show">
            {Object.entries(TABS).map(([id, label]) => <button key={id} aria-pressed={tab === id} onClick={() => setTab(id)}>{label}</button>)}
          </div>
          <IconButton icon={RefreshCw} label="Load the newest numbers" disabled={busy || !data} onClick={() => run(fetchAll)} />
        </div>

        {problem && <div className="empty"><p>{problem}</p><Button variant="outline-primary" onClick={start}>Try again</Button></div>}
        {!data && !problem && <div className="stats" role="status" aria-label="Loading">{[1, 2, 3, 4].map((n) => <div key={n} className="skeleton" style={{ height: 104 }} />)}</div>}
        {data && tab === "overview" && <Overview data={data} onRoom={setRoomId} />}
        {data && tab === "rooms" && <Rooms joins={data.joins} onRoom={setRoomId} />}
        {data && tab === "sessions" && <Sessions sessions={data.sessions} onRoom={setRoomId} />}
      </main>
      <RoomDetails roomId={roomId} onHide={() => setRoomId(null)} />
    </div>
  );
};

const Overview = ({ data: { totals, joins, messages, runs }, onRoom }) => (
  <>
    <dl className="stats">
      <Stat icon={Users} label="People with an account" value={totals.totalUsers} />
      <Stat icon={LayoutGrid} label="Rooms joined at least once" value={totals.totalRooms} />
      <Stat icon={MessageSquare} label="Chat messages" value={totals.totalMessages} />
      <Stat icon={Play} label="Code runs" value={totals.totalCodeRuns} />
    </dl>
    <p className="muted small">The 10 busiest rooms for each measure. Choose a room to see who was active in it.</p>
    <div className="charts">
      <Bars title="Times joined" unit="joins" rows={joins.slice(0, 10).map((r) => [r._id, r.totalUsersJoined])} onRoom={onRoom} />
      <Bars title="Chat messages" unit="messages" rows={messages.map((r) => [r._id, r.totalMessages])} onRoom={onRoom} />
      <Bars title="Code runs" unit="runs" rows={runs.map((r) => [r._id, r.totalRuns])} onRoom={onRoom} />
    </div>
  </>
);

const Stat = ({ icon: Icon, label, value }) => <div className="stat"><dt><Icon size={16} aria-hidden="true" />{label}</dt><dd>{value.toLocaleString()}</dd></div>;

// Every bar shows its number and is a button, so the chart is also its own table
const Bars = ({ title, unit, rows, onRoom }) => {
  const top = Math.max(1, ...rows.map(([, value]) => value));
  return (
    <section className="chart">
      <h2>{title}</h2>
      {!rows.length && <p className="muted mb-0">Nothing yet.</p>}
      <ol>
        {rows.map(([id, value]) => (
          <li key={id}>
            <button onClick={() => onRoom(id)} data-tip={`${id}: ${value.toLocaleString()} ${unit}`} aria-label={`Room ${id}: ${value} ${unit}`}>
              <span className="bar-name">{id}</span>
              <span className="bar-track"><i style={{ width: `${(value / top) * 100}%` }} /><b>{value.toLocaleString()}</b></span>
            </button>
          </li>
        ))}
      </ol>
    </section>
  );
};

const SearchBox = ({ value, onChange, label }) => (
  <div className="field-icon mb-3" style={{ maxWidth: 360 }}><Search size={16} aria-hidden="true" /><Form.Control type="search" value={value} onChange={(e) => onChange(e.target.value)} placeholder={label} aria-label={label} /></div>
);

// Long lists are drawn a part at a time
const Table = ({ head, rows, empty, children }) => {
  const [count, setCount] = useState(PAGE);
  return (
    <div className="table-card">
      <div className="table-responsive">
        <table className="table table-hover">
          <thead><tr>{head.map(([label, right]) => <th key={label} className={right ? "text-end" : ""}>{label}</th>)}</tr></thead>
          <tbody>{rows.slice(0, count).map(children)}</tbody>
        </table>
      </div>
      {!rows.length && <p className="empty mb-0">{empty}</p>}
      {rows.length > count && <Button variant="outline-secondary" size="sm" className="m-3" onClick={() => setCount(count + PAGE)}>Show more ({rows.length - count} left)</Button>}
    </div>
  );
};

const Rooms = ({ joins, onRoom }) => {
  const [search, setSearch] = useState("");
  const rows = joins.filter((r) => String(r._id).toLowerCase().includes(search.trim().toLowerCase()));
  return (
    <>
      <SearchBox value={search} onChange={setSearch} label="Search room IDs" />
      <Table head={[["Room"], ["Times joined", true]]} rows={rows} empty="No room matches.">
        {(r) => <tr key={r._id}><td><button className="link-btn mono" onClick={() => onRoom(r._id)}>{r._id}</button></td><td className="text-end number">{r.totalUsersJoined.toLocaleString()}</td></tr>}
      </Table>
    </>
  );
};

const Sessions = ({ sessions, onRoom }) => {
  const [search, setSearch] = useState("");
  const text = search.trim().toLowerCase();
  const rows = sessions.filter((s) => [s.username, s.email, s.roomId].some((part) => (part || "").toLowerCase().includes(text)));
  return (
    <>
      <SearchBox value={search} onChange={setSearch} label="Search people, emails or rooms" />
      <p className="muted small">The last {sessions.length} times someone joined a room.</p>
      <Table head={[["Person"], ["Joined"], ["Room"], ["Messages in the room", true]]} rows={rows} empty="Nothing matches.">
        {(s) => (
          <tr key={s._id}>
            <td><div className="d-flex align-items-center gap-2"><Avatar id={s.email || s.username || "?"} name={s.username || "?"} size={32} /><div><strong>{s.username || "Unknown"}</strong><div className="muted small">{s.email}</div></div></div></td>
            <td className="text-nowrap">{s.joinedAt ? new Date(s.joinedAt).toLocaleString([], { dateStyle: "medium", timeStyle: "short" }) : "Unknown"}</td>
            <td><button className="link-btn mono" onClick={() => onRoom(s.roomId)}>{s.roomId}</button></td>
            <td className="text-end number">{s.messagesSent}</td>
          </tr>
        )}
      </Table>
    </>
  );
};

const RoomDetails = ({ roomId, onHide }) => {
  const [details, setDetails] = useState(null);
  const [problem, setProblem] = useState("");
  useEffect(() => {
    if (!roomId) return undefined;
    let current = true;
    setDetails(null);
    setProblem("");
    const path = `/rooms/${encodeURIComponent(roomId)}`;
    Promise.all([get(`${path}/user-activity`), get(`${path}/code-activity`)])
      .then(([chat, code]) => current && setDetails({ chat, code })).catch((e) => current && setProblem(e.message));
    return () => { current = false; };
  }, [roomId]);

  return (
    <Offcanvas show={Boolean(roomId)} onHide={onHide} placement="end" aria-labelledby="details-title">
      <Offcanvas.Header closeButton><Offcanvas.Title as="h2" className="h5" id="details-title">Room <span className="mono fs-6">{roomId}</span></Offcanvas.Title></Offcanvas.Header>
      <Offcanvas.Body>
        {problem && <p className="text-danger">{problem}</p>}
        {!details && !problem && <Spinner size="sm" role="status" aria-label="Loading" />}
        {details && (
          <>
            <h3 className="h6">Who sent messages</h3>
            {!details.chat.length && <p className="muted">Nobody.</p>}
            <ul className="activity">{details.chat.map((p) => <li key={p._id}><Person name={p.username} email={p.email} /><span className="number">{p.messagesSent}</span></li>)}</ul>
            <h3 className="h6 mt-4">Who ran code</h3>
            {!details.code.length && <p className="muted">Nobody.</p>}
            <ul className="activity">{details.code.map((p) => <li key={p._id}><Person name={p._id} email={p.email} note={p.languagesUsed.join(", ")} /><span className="number">{p.totalExecutions}</span></li>)}</ul>
          </>
        )}
      </Offcanvas.Body>
    </Offcanvas>
  );
};

const Person = ({ name, email, note }) => (
  <><Avatar id={email || name || "?"} name={name || "?"} size={32} /><div className="flex-grow-1 text-break"><strong>{name || "Unknown"}</strong><div className="muted small">{email}</div>{note && <div className="muted small">{note}</div>}</div></>
);

export default Analytics;
