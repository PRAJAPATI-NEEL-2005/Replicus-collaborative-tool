import { useCallback, useContext, useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Button, Dropdown, Form, Modal } from "react-bootstrap";
import { ArrowRight, BarChart3, ClipboardList, Code2, GraduationCap, LayoutGrid, Link2, List, LogOut, MoreVertical, Moon, Pencil, Pin, Plus, Search, Sun, Trash2, UserMinus, Lock, Users } from "lucide-react";
import toast from "react-hot-toast";
import { AuthContext } from "../context/AuthContext";
import { SettingsContext } from "../context/SettingsContext";
import { api } from "../api";
import { matches } from "../lib/keys";
import { copy, roomIdFrom, roomLink, roomPath } from "../lib/links";
import { arrangeRooms, SORTS } from "../lib/rooms";
import { useStored } from "../lib/stored";
import { timeAgo } from "../lib/time";
import { LANGUAGES } from "../shared/languages";
import CommandMenu from "./CommandMenu";
import TopBar from "./TopBar";
import { BusyButton, Confirm, IconButton, mark, useAction, useTitle } from "./ui";

export const MODES = {
  collab: { label: "Collaboration", create: "New collaboration room", icon: Code2, text: "Write code together. Everyone can edit unless you change it." },
  interview: { label: "Interview", create: "New interview", icon: ClipboardList, text: "A question, a timer, private notes and a report at the end." },
  classroom: { label: "Classroom", create: "New class", icon: GraduationCap, text: "Set a task. Each student gets their own editor, and you can open any of them." },
};

const FILTERS = { all: "All kinds", collab: "Collaboration", interview: "Interviews", classroom: "Classes" };

const Home = () => {
  const { user, logout } = useContext(AuthContext);
  const { theme, change } = useContext(SettingsContext);
  const navigate = useNavigate();
  const [rooms, setRooms] = useState(null);
  const [problem, setProblem] = useState("");
  const [dialog, setDialog] = useState(null); // { kind: "create" | "rename" | "delete" | "leave", room, mode }
  const [menu, setMenu] = useState(false);
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState("all");
  const [sort, setSort] = useStored("roomSort", "active");
  const [view, setView] = useStored("roomView", "grid");
  const [pinned, setPinned] = useStored(`pinned:${user.id}`, []);
  useTitle("My rooms");

  const load = useCallback(async () => {
    try {
      setProblem("");
      setRooms((await api.get("/api/rooms")).rooms);
    } catch (error) {
      setProblem(error.message);
    }
  }, []);
  useEffect(() => { load(); }, [load]);
  useEffect(() => {
    const onKey = (e) => {
      if (!matches(e, "Mod+K")) return;
      e.preventDefault();
      if (!document.querySelector(".modal.show")) setMenu(true);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const close = () => setDialog(null);
  const shown = useMemo(() => arrangeRooms(rooms || [], { search, filter, sort, pinned }), [rooms, search, filter, sort, pinned]);
  const togglePin = (id) => setPinned((old) => (old.includes(id) ? old.filter((p) => p !== id) : [...old, id]));

  const commands = useMemo(() => [
    ...Object.entries(MODES).map(([id, mode]) => ({ id: `new-${id}`, group: "Create", label: mode.create, icon: mode.icon, run: () => setDialog({ kind: "create", mode: id }) })),
    ...arrangeRooms(rooms || [], { sort: "active", pinned }).map((r) => ({ id: r.roomId, group: "Open a room", label: r.name, detail: r.isOwner ? "" : `by ${r.ownerName}`, icon: MODES[r.mode].icon, run: () => navigate(roomPath(r.roomId)) })),
    { id: "theme", group: "Other", label: theme === "dark" ? "Use light theme" : "Use dark theme", icon: theme === "dark" ? Sun : Moon, run: () => change({ theme: theme === "dark" ? "light" : "dark" }) },
    user.role === "admin" && { id: "analytics", group: "Other", label: "Analytics", icon: BarChart3, run: () => navigate("/analytics") },
    { id: "logout", group: "Other", label: "Log out", icon: LogOut, run: logout },
  ].filter(Boolean), [rooms, pinned, theme, change, user.role, navigate, logout]);

  return (
    <div className="page">
      <a href="#main" className="skip-link">Skip to the content</a>
      <TopBar onSearch={() => setMenu(true)} />

      <main className="home" id="main">
        <h1 className="mb-1">Hello, {user.name.trim().split(/\s+/)[0]}</h1>
        <p className="muted mb-0">Start a room, or open one with its link. Your code, chat and history are saved in each room.</p>

        <div className="starters">
          {Object.entries(MODES).map(([id, mode]) => (
            <button key={id} className="starter" onClick={() => setDialog({ kind: "create", mode: id })}>
              <span className={`mode-icon ${id}`}><mode.icon size={21} aria-hidden="true" /></span>
              <span><strong>{mode.create}</strong><small>{mode.text}</small></span>
              <ArrowRight size={17} aria-hidden="true" />
            </button>
          ))}
        </div>
        <JoinForm onJoin={(id) => navigate(roomPath(id))} />

        {(rooms?.length > 0 || (!rooms && !problem)) && (
          <div className="home-tools">
            <h2>My rooms</h2>
            {rooms?.length > 0 && (
              <>
                <div className="field-icon"><Search size={15} aria-hidden="true" /><Form.Control size="sm" type="search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search rooms" aria-label="Search rooms" /></div>
                <Form.Select size="sm" value={filter} onChange={(e) => setFilter(e.target.value)} aria-label="Kind of room">{Object.entries(FILTERS).map(([id, label]) => <option key={id} value={id}>{label}</option>)}</Form.Select>
                <Form.Select size="sm" value={sort} onChange={(e) => setSort(e.target.value)} aria-label="Order">{Object.entries(SORTS).map(([id, { label }]) => <option key={id} value={id}>{label}</option>)}</Form.Select>
                <div className="view-switch">
                  <IconButton icon={LayoutGrid} label="Show as cards" active={view === "grid"} onClick={() => setView("grid")} />
                  <IconButton icon={List} label="Show as a list" active={view === "rows"} onClick={() => setView("rows")} />
                </div>
              </>
            )}
          </div>
        )}

        {problem && <div className="empty"><p>{problem}</p><Button variant="outline-primary" onClick={load}>Try again</Button></div>}
        {!problem && !rooms && (
          <div role="status">
            <div className="room-grid" aria-hidden="true">{[1, 2, 3].map((n) => <div key={n} className="skeleton" style={{ height: 148 }} />)}</div>
            <p className="muted small mt-3">Loading your rooms. This can take a minute if the server was asleep.</p>
          </div>
        )}
        {rooms && !rooms.length && <div className="empty"><img src={mark} alt="" /><h2 className="h5">No rooms yet</h2><p>Create a room, then send its link to the people you want to work with.</p><Button onClick={() => setDialog({ kind: "create" })}><Plus size={17} />Create your first room</Button></div>}
        {rooms?.length > 0 && !shown.length && <div className="empty"><p>No room matches this search.</p><Button variant="outline-primary" size="sm" onClick={() => { setSearch(""); setFilter("all"); }}>Show all rooms</Button></div>}

        <ul className={`room-grid ${view}`}>
          {shown.map((room) => <RoomCard key={room.roomId} room={room} onDialog={setDialog} pinned={pinned.includes(room.roomId)} onPin={() => togglePin(room.roomId)} />)}
        </ul>
      </main>

      {menu && <CommandMenu commands={commands} onHide={() => setMenu(false)} />}
      {dialog?.kind === "create" && <CreateRoom mode={dialog.mode} onHide={close} onCreated={(room) => navigate(roomPath(room.roomId))} />}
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

const STATES = { waiting: "Not started", running: "In progress", ended: "Finished" };

const RoomCard = ({ room, onDialog, pinned, onPin }) => {
  const mode = MODES[room.mode];
  const share = async () => {
    if (await copy(roomLink(room.roomId))) toast.success("Link copied");
    else toast.error(`Couldn't copy. The room ID is ${room.roomId}`);
  };
  return (
    <li className="room-card">
      <span className={`mode-icon ${room.mode}`}><mode.icon size={20} aria-hidden="true" /></span>
      <div className="room-title-box">
        <Link to={roomPath(room.roomId)} className="stretched-link room-name">{room.name}</Link>
        <span className="room-kind">{mode.label}</span>
      </div>
      <div className="room-meta">
        <span className="tag">{LANGUAGES[room.language].label}</span>
        {room.interviewState && <span className={`tag ${room.interviewState === "running" ? "good" : ""}`}>{STATES[room.interviewState]}</span>}
        {room.locked && <span className="tag warn" title="New people can't join"><Lock size={12} aria-hidden="true" />Locked</span>}
      </div>
      <div className="room-foot">
        <span title={room.memberCount === 1 ? "1 member" : `${room.memberCount} members`}><Users size={14} aria-label="Members" /> {room.memberCount}</span>
        <span className="text-truncate">{room.isOwner ? "Yours" : `By ${room.ownerName}`}</span>
        <span className="ms-auto text-nowrap">{timeAgo(room.lastActiveAt)}</span>
      </div>
      <div className="room-actions">
        <IconButton icon={Pin} size={15} className="pin" label={pinned ? `Unpin ${room.name}` : `Pin ${room.name}`} active={pinned} onClick={onPin} />
        <Dropdown align="end">
          <Dropdown.Toggle as="button" className="icon-btn plain-toggle" aria-label={`Options for ${room.name}`}><MoreVertical size={16} /></Dropdown.Toggle>
          <Dropdown.Menu>
            <Dropdown.Item onClick={share}><Link2 size={15} className="me-2" />Copy link</Dropdown.Item>
            {room.role === "host" && <Dropdown.Item onClick={() => onDialog({ kind: "rename", room })}><Pencil size={15} className="me-2" />Rename</Dropdown.Item>}
            {room.isOwner
              ? <Dropdown.Item className="text-danger" onClick={() => onDialog({ kind: "delete", room })}><Trash2 size={15} className="me-2" />Delete</Dropdown.Item>
              : <Dropdown.Item className="text-danger" onClick={() => onDialog({ kind: "leave", room })}><UserMinus size={15} className="me-2" />Leave</Dropdown.Item>}
          </Dropdown.Menu>
        </Dropdown>
      </div>
    </li>
  );
};

const CreateRoom = ({ mode: chosen = "collab", onHide, onCreated }) => {
  const [form, setForm] = useState({ name: "", mode: chosen, language: "javascript" });
  const [run, busy] = useAction();
  const submit = async (e) => {
    e.preventDefault();
    const result = await run(() => api.post("/api/rooms", form));
    if (result) onCreated(result.room);
  };
  return (
    <Modal show onHide={onHide} centered>
      <Form onSubmit={submit}>
        <Modal.Header closeButton><Modal.Title as="h2" className="h5">New room</Modal.Title></Modal.Header>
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
                <span className={`mode-icon ${id}`}><mode.icon size={20} aria-hidden="true" /></span>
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
        <Modal.Header closeButton><Modal.Title as="h2" className="h5">Rename room</Modal.Title></Modal.Header>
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
