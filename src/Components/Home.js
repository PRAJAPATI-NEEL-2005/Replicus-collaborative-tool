import { useCallback, useContext, useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Button, Dropdown, Form, Modal, Spinner } from "react-bootstrap";
import { BarChart3, ClipboardList, Code2, GraduationCap, Link2, LogOut, MoreVertical, Moon, Pencil, Plus, Search, Sun, Trash2, UserMinus, Lock, Users } from "lucide-react";
import toast from "react-hot-toast";
import { AuthContext } from "../context/AuthContext";
import { SettingsContext } from "../context/SettingsContext";
import { api } from "../api";
import { copy, roomIdFrom, roomLink, roomPath } from "../lib/links";
import { timeAgo } from "../lib/time";
import { LANGUAGES } from "../shared/languages";
import { Avatar, BusyButton, Confirm, IconButton, useAction } from "./ui";
import logo from "./logo.png";

export const MODES = {
  collab: { label: "Collaboration", icon: Code2, text: "Write code together. Everyone can edit unless you change it." },
  interview: { label: "Interview", icon: ClipboardList, text: "A question, a timer, private notes and a report at the end." },
  classroom: { label: "Classroom", icon: GraduationCap, text: "Set a task. Each student gets their own editor, and you can open any of them." },
};

const Home = () => {
  const { user, logout } = useContext(AuthContext);
  const { theme, change } = useContext(SettingsContext);
  const navigate = useNavigate();
  const [rooms, setRooms] = useState(null);
  const [problem, setProblem] = useState("");
  const [search, setSearch] = useState("");
  const [dialog, setDialog] = useState(null); // { kind: "create" | "rename" | "delete" | "leave", room }

  const load = useCallback(async () => {
    try {
      setProblem("");
      setRooms((await api.get("/api/rooms")).rooms);
    } catch (error) {
      setProblem(error.message);
    }
  }, []);
  useEffect(() => { load(); }, [load]);

  const close = () => setDialog(null);
  const shown = (rooms || []).filter((r) => r.name.toLowerCase().includes(search.trim().toLowerCase()));

  return (
    <div className="page">
      <header className="topbar home-bar">
        <span className="brand"><img src={logo} alt="" /> REPLICUS</span>
        <div className="ms-auto d-flex align-items-center gap-2">
          <IconButton icon={theme === "dark" ? Sun : Moon} label={theme === "dark" ? "Use light theme" : "Use dark theme"} onClick={() => change({ theme: theme === "dark" ? "light" : "dark" })} />
          <Dropdown align="end">
            <Dropdown.Toggle as="button" className="plain-toggle" aria-label="Your account"><Avatar id={user.id} name={user.name} size={36} /></Dropdown.Toggle>
            <Dropdown.Menu>
              <div className="px-3 py-1"><strong>{user.name}</strong><div className="small muted">{user.email}</div></div>
              <Dropdown.Divider />
              {user.role === "admin" && <Dropdown.Item as={Link} to="/analytics"><BarChart3 size={16} className="me-2" />Analytics</Dropdown.Item>}
              <Dropdown.Item onClick={logout}><LogOut size={16} className="me-2" />Log out</Dropdown.Item>
            </Dropdown.Menu>
          </Dropdown>
        </div>
      </header>

      <main className="home">
        <div className="d-flex flex-wrap align-items-end justify-content-between gap-3 mb-4">
          <div>
            <h1 className="h3 fw-bold mb-1">My rooms</h1>
            <p className="muted mb-0">Your code, chat and history are saved in each room.</p>
          </div>
          <Button onClick={() => setDialog({ kind: "create" })}><Plus size={18} className="me-1" />New room</Button>
        </div>

        <div className="home-tools">
          <JoinForm onJoin={(id) => navigate(roomPath(id))} />
          {rooms?.length > 5 && (
            <label className="search"><Search size={16} aria-hidden="true" /><input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search rooms" aria-label="Search rooms" /></label>
          )}
        </div>

        {problem && <div className="empty"><p>{problem}</p><Button variant="outline-primary" onClick={load}>Try again</Button></div>}
        {!problem && !rooms && <div className="empty" role="status"><Spinner variant="primary" /><p className="mt-3 mb-0">Loading your rooms. This can take a minute if the server was asleep.</p></div>}
        {rooms && !rooms.length && <div className="empty"><h2 className="h5">No rooms yet</h2><p>Create a room, then send its link to the people you want to work with.</p><Button onClick={() => setDialog({ kind: "create" })}>Create your first room</Button></div>}
        {rooms?.length > 0 && !shown.length && <div className="empty">No room matches “{search}”.</div>}

        <ul className="room-grid">
          {shown.map((room) => <RoomCard key={room.roomId} room={room} onDialog={setDialog} />)}
        </ul>
      </main>

      {dialog?.kind === "create" && <CreateRoom onHide={close} onCreated={(room) => navigate(roomPath(room.roomId))} />}
      {dialog?.kind === "rename" && <RenameRoom room={dialog.room} onHide={close} onDone={load} />}
      <Confirm show={dialog?.kind === "delete"} title="Delete this room?" action="Delete room" onHide={close}
        onConfirm={async () => { await api.delete(`/api/rooms/${dialog.room.roomId}`); await load(); }}>
        <strong>{dialog?.room?.name}</strong> and its code, history, comments and notes will be deleted for everyone. This can't be undone.
      </Confirm>
      <Confirm show={dialog?.kind === "leave"} title="Leave this room?" action="Leave room" onHide={close}
        onConfirm={async () => { await api.delete(`/api/rooms/${dialog.room.roomId}/membership`); await load(); }}>
        <strong>{dialog?.room?.name}</strong> will disappear from your list. You can join again with its link, unless the host locks it.
      </Confirm>
    </div>
  );
};

const JoinForm = ({ onJoin }) => {
  const [value, setValue] = useState("");
  const submit = (e) => {
    e.preventDefault();
    const id = roomIdFrom(value);
    if (id) onJoin(id);
    else toast.error("Paste a room link or ID.");
  };
  return (
    <form className="join" onSubmit={submit}>
      <Link2 size={16} aria-hidden="true" />
      <input value={value} onChange={(e) => setValue(e.target.value)} placeholder="Paste a room link or ID" aria-label="Room link or ID" />
      <Button type="submit" size="sm" variant="outline-primary" disabled={!value.trim()}>Join</Button>
    </form>
  );
};

const RoomCard = ({ room, onDialog }) => {
  const mode = MODES[room.mode];
  const share = async () => {
    if (await copy(roomLink(room.roomId))) toast.success("Link copied");
    else toast.error(`Couldn't copy. The room ID is ${room.roomId}`);
  };
  return (
    <li className="room-card">
      <Link to={roomPath(room.roomId)} className="stretched-link room-name">{room.name}</Link>
      <div className="room-meta">
        <span className={`tag ${room.mode}`}><mode.icon size={13} />{mode.label}</span>
        {room.interviewState && <span className="tag">{{ waiting: "Not started", running: "In progress", ended: "Finished" }[room.interviewState]}</span>}
        <span className="tag">{LANGUAGES[room.language].label}</span>
        {room.locked && <span className="tag" title="New people can't join"><Lock size={12} />Locked</span>}
      </div>
      <div className="room-foot">
        <span title="Members"><Users size={14} /> {room.memberCount}</span>
        <span>{room.isOwner ? "Yours" : `By ${room.ownerName}`}</span>
        <span className="ms-auto">{timeAgo(room.lastActiveAt)}</span>
      </div>
      <Dropdown align="end" className="room-menu">
        <Dropdown.Toggle as="button" className="icon-btn plain-toggle" aria-label={`Options for ${room.name}`}><MoreVertical size={16} /></Dropdown.Toggle>
        <Dropdown.Menu>
          <Dropdown.Item onClick={share}><Link2 size={15} className="me-2" />Copy link</Dropdown.Item>
          {room.role === "host" && <Dropdown.Item onClick={() => onDialog({ kind: "rename", room })}><Pencil size={15} className="me-2" />Rename</Dropdown.Item>}
          {room.isOwner
            ? <Dropdown.Item className="text-danger" onClick={() => onDialog({ kind: "delete", room })}><Trash2 size={15} className="me-2" />Delete</Dropdown.Item>
            : <Dropdown.Item className="text-danger" onClick={() => onDialog({ kind: "leave", room })}><UserMinus size={15} className="me-2" />Leave</Dropdown.Item>}
        </Dropdown.Menu>
      </Dropdown>
    </li>
  );
};

const CreateRoom = ({ onHide, onCreated }) => {
  const [form, setForm] = useState({ name: "", mode: "collab", language: "javascript" });
  const [run, busy] = useAction();
  const submit = async (e) => {
    e.preventDefault();
    const result = await run(() => api.post("/api/rooms", form));
    if (result) onCreated(result.room);
  };
  return (
    <Modal show onHide={onHide} centered>
      <Form onSubmit={submit}>
        <Modal.Header closeButton><Modal.Title as="h5">New room</Modal.Title></Modal.Header>
        <Modal.Body>
          <Form.Group className="mb-3" controlId="room-name">
            <Form.Label>Name</Form.Label>
            <Form.Control autoFocus required maxLength={80} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="Sorting practice" />
          </Form.Group>
          <fieldset className="mb-3">
            <legend className="form-label fs-6">What is it for?</legend>
            {Object.entries(MODES).map(([id, mode]) => (
              <label key={id} className={`choice ${form.mode === id ? "chosen" : ""}`}>
                <input type="radio" name="mode" value={id} checked={form.mode === id} onChange={() => setForm({ ...form, mode: id })} />
                <mode.icon size={20} aria-hidden="true" />
                <span><strong>{mode.label}</strong><small>{mode.text}</small></span>
              </label>
            ))}
          </fieldset>
          <Form.Group controlId="room-language">
            <Form.Label>Start with</Form.Label>
            <Form.Select value={form.language} onChange={(e) => setForm({ ...form, language: e.target.value })}>
              {Object.entries(LANGUAGES).map(([id, l]) => <option key={id} value={id}>{id === "html" ? "Website (HTML, CSS, JavaScript)" : l.label}</option>)}
            </Form.Select>
          </Form.Group>
        </Modal.Body>
        <Modal.Footer>
          <Button variant="outline-secondary" onClick={onHide}>Cancel</Button>
          <BusyButton type="submit" busy={busy}>Create room</BusyButton>
        </Modal.Footer>
      </Form>
    </Modal>
  );
};

const RenameRoom = ({ room, onHide, onDone }) => {
  const [name, setName] = useState(room.name);
  const [run, busy] = useAction();
  const submit = async (e) => {
    e.preventDefault();
    if (!await run(() => api.patch(`/api/rooms/${room.roomId}`, { name }))) return;
    onHide();
    onDone();
  };
  return (
    <Modal show onHide={onHide} centered>
      <Form onSubmit={submit}>
        <Modal.Header closeButton><Modal.Title as="h5">Rename room</Modal.Title></Modal.Header>
        <Modal.Body><Form.Control autoFocus required maxLength={80} value={name} onChange={(e) => setName(e.target.value)} aria-label="Room name" /></Modal.Body>
        <Modal.Footer>
          <Button variant="outline-secondary" onClick={onHide}>Cancel</Button>
          <BusyButton type="submit" busy={busy}>Save</BusyButton>
        </Modal.Footer>
      </Form>
    </Modal>
  );
};

export default Home;
