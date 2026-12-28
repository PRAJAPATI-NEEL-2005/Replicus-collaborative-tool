import { useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { Badge, Button, Dropdown, Form } from "react-bootstrap";
import {
  Bot, ClipboardList, Download, Eye, FolderOpen, GraduationCap, History, Link2, MessageSquare, MessageSquarePlus, Moon, PanelRight,
  Play, Settings, SlidersHorizontal, Sun, Wand2, X, FlaskConical, Loader2, FileCode2,
} from "lucide-react";
import toast from "react-hot-toast";
import { AuthContext } from "../../context/AuthContext";
import { SettingsContext } from "../../context/SettingsContext";
import { api } from "../../api";
import { copy, download, roomLink } from "../../lib/links";
import { duration } from "../../lib/time";
import { canFormat } from "../../lib/format";
import { LANGUAGES } from "../../shared/languages";
import Loading from "../Loading";
import { Avatar, IconButton, useAction } from "../ui";
import { RoomContext, useClient, useRoom, useRoomClient } from "./useRoom";
import CodeEditor, { commentPosition } from "./CodeEditor";
import Files from "./Files";
import People from "./People";
import Bottom from "./Bottom";
import Preview from "./Preview";
import Chat from "./Chat";
import Comments from "./Comments";
import Task from "./Task";
import Classroom from "./Classroom";
import Ai from "./Ai";
import VersionHistory from "./VersionHistory";
import RoomSettings from "./RoomSettings";
import logo from "../logo.png";
import "./workspace.css";

const Workspace = () => {
  const { roomId } = useParams();
  const { token, user, logout } = useContext(AuthContext);
  const client = useRoomClient(roomId, token, user);
  if (!client) return <Loading />;
  return (
    <RoomContext.Provider value={client}>
      <Gate logout={logout} />
    </RoomContext.Provider>
  );
};

// Shows the room once it's open, or why it can't be opened
const Gate = ({ logout }) => {
  const problem = useRoom((s) => s.problem);
  const ready = useRoom((s) => Boolean(s.session));
  const navigate = useNavigate();
  if (problem) {
    return (
      <div className="page d-flex flex-column align-items-center justify-content-center text-center p-4" role="alert">
        <h1 className="h4">{problem.title}</h1>
        <p className="muted">{problem.message}</p>
        {problem.loggedOut ? <Button onClick={logout}>Log in</Button> : <Button onClick={() => navigate("/home")}>Go to my rooms</Button>}
      </div>
    );
  }
  return ready ? <Room /> : <Loading text="Opening the room. This can take a minute if the server was asleep." />;
};

const Room = () => {
  const client = useClient();
  const { theme, fontSize, sound, change } = useContext(SettingsContext);
  const { user } = useContext(AuthContext);
  const room = useRoom((s) => s.room);
  const status = useRoom((s) => s.status);
  const session = useRoom((s) => s.session);
  const files = useRoom((s) => s.files);
  const fileId = useRoom((s) => s.fileId);
  const canEdit = useRoom((s) => s.canEdit);
  const comments = useRoom((s) => s.comments);
  const following = useRoom((s) => s.following);
  const people = useRoom((s) => s.people);
  const running = useRoom((s) => s.running);

  const isHost = room.role === "host";
  const file = files.find((f) => f.id === fileId);
  const editor = useRef(null);
  const [run] = useAction();
  const [sending, setSending] = useState(false);

  // ---------- Panels ----------

  const wide = window.innerWidth >= 1000;
  const [left, setLeft] = useState(wide);
  const [right, setRight] = useState(() => (wide ? { interview: "task", classroom: "class" }[room.mode] || "chat" : null));
  const [bottom, setBottom] = useState("output");
  const [preview, setPreview] = useState(false);
  const [unread, setUnread] = useState(0);
  const [draft, setDraft] = useState(null); // the line a new comment is about
  const [openComment, setOpenComment] = useState(null);
  const [aiOn, setAiOn] = useState(false);

  useEffect(() => { api.get("/api/ai/status").then((s) => setAiOn(s.enabled)).catch(() => {}); }, []);
  useEffect(() => { document.title = `${room.name} · Replicus`; return () => { document.title = "Replicus"; }; }, [room.name]);

  const rightRef = useRef(right);
  rightRef.current = right;
  useEffect(() => {
    client.onMessage = (message) => {
      if (rightRef.current === "chat" && !document.hidden) return;
      setUnread((n) => n + 1);
      toast(`${message.name}: ${message.text.slice(0, 80)}`, { icon: "💬" });
    };
    return () => { client.onMessage = null; };
  }, [client]);
  useEffect(() => { if (right === "chat") setUnread(0); }, [right]);

  // Leaving while offline would lose the last edits
  useEffect(() => {
    const warn = (e) => { if (client.hasUnsentWork()) e.preventDefault(); };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [client]);

  const aiAllowed = aiOn && room.aiEnabled && (room.mode !== "interview" || isHost);
  const seesHistory = room.mode !== "interview" || isHost;
  const panels = useMemo(() => [
    room.mode === "interview" && { id: "task", label: "Interview", icon: ClipboardList, Panel: Task },
    room.mode === "classroom" && { id: "class", label: "Class", icon: GraduationCap, Panel: Classroom },
    { id: "chat", label: "Chat", icon: MessageSquare, Panel: Chat },
    { id: "comments", label: "Comments", icon: MessageSquarePlus, Panel: Comments },
    aiAllowed && { id: "ai", label: "AI helper", icon: Bot, Panel: Ai },
    seesHistory && { id: "history", label: "History", icon: History, Panel: VersionHistory },
    isHost && { id: "settings", label: "Room settings", icon: Settings, Panel: RoomSettings },
  ].filter(Boolean), [room.mode, aiAllowed, seesHistory, isHost]);
  const active = panels.find((p) => p.id === right);

  // ---------- Actions ----------

  const canRun = file && LANGUAGES[file.language]?.runnable;
  const execute = useCallback(async (what) => {
    if (sending || !file) return;
    setBottom(what === "tests" ? "tests" : "output");
    setSending(true);
    await run(() => api.post(client.docPath(what === "tests" ? "/tests/run" : "/run"), { fileId: file.id }));
    setSending(false);
  }, [client, file, run, sending]);

  useEffect(() => {
    const onKey = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key === "Enter" && canRun && canEdit) {
        e.preventDefault();
        e.stopPropagation(); // otherwise the editor also adds a line
        execute("run");
      } else if ((e.ctrlKey || e.metaKey) && e.key === "s") {
        e.preventDefault();
        toast(client.getState().status === "online" ? "Everything is saved automatically" : "You're offline. Your changes are kept in this tab until you reconnect.", { id: "save" });
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [canRun, canEdit, execute, client]);

  const share = async () => {
    if (await copy(roomLink(room.roomId))) toast.success(room.locked ? "Link copied. The room is locked, so only members can open it." : "Link copied. Anyone with it can join after logging in.");
    else toast.error(`Couldn't copy. The room ID is ${room.roomId}`);
  };

  const startComment = () => {
    setDraft({ ...editor.current.currentLine(), fileId: file.id, fileName: file.name });
    setRight("comments");
  };

  const showComment = useCallback((comment) => {
    client.selectFile(comment.fileId);
    // The editor for that file may still have to open
    setTimeout(() => {
      const index = commentPosition(client.getState().session, comment);
      if (index !== null) editor.current?.show(index);
    }, 50);
  }, [client]);

  const onCommentClick = useCallback((id) => { setOpenComment(id); setRight("comments"); }, []);
  const text = file && session.text(file.id);
  const followed = people.find((p) => p.id === following);
  const htmlFiles = files.some((f) => f.language === "html");
  const owner = room.mode === "classroom" && room.members.find((m) => m.userId === session.owner);

  return (
    <div className="workspace">
      <header className="topbar">
        <Link to="/home" className="brand" title="My rooms"><img src={logo} alt="My rooms" /></Link>
        <IconButton icon={FolderOpen} label={left ? "Hide files" : "Show files"} active={left} onClick={() => setLeft(!left)} />
        <h1 className="room-title" title={room.name}>{room.name}</h1>
        <Status status={status} canEdit={canEdit} />
        {room.interview && <Timer room={room} />}

        <div className="ms-auto d-flex align-items-center gap-2">
          <div className="faces d-none d-md-flex">
            {room.members.filter((m) => m.online && m.userId !== user.id).slice(0, 5).map((m) => <Avatar key={m.userId} id={m.userId} name={m.name} size={28} />)}
          </div>
          <Button size="sm" onClick={share}><Link2 size={15} className="me-1" />Share</Button>
          <IconButton icon={theme === "dark" ? Sun : Moon} label={theme === "dark" ? "Use light theme" : "Use dark theme"} onClick={() => change({ theme: theme === "dark" ? "light" : "dark" })} />
          <Dropdown align="end" autoClose="outside">
            <Dropdown.Toggle as="button" className="icon-btn plain-toggle" aria-label="Editor preferences" title="Editor preferences"><SlidersHorizontal size={16} /></Dropdown.Toggle>
            <Dropdown.Menu className="p-3" style={{ width: 230 }}>
              <Form.Label htmlFor="font-size" className="small">Font size: {fontSize}</Form.Label>
              <Form.Range id="font-size" min={11} max={24} value={fontSize} onChange={(e) => change({ fontSize: Number(e.target.value) })} />
              <Form.Check id="sound" type="switch" label="Typing sounds" checked={sound} onChange={(e) => change({ sound: e.target.checked })} />
            </Dropdown.Menu>
          </Dropdown>
          <IconButton icon={PanelRight} label={right ? "Hide side panel" : "Show side panel"} active={Boolean(right)} onClick={() => setRight(right ? null : panels[0].id)} />
        </div>
      </header>

      {status === "reconnecting" && <div className="notice" role="status">Reconnecting… You can keep typing. Your changes will be sent when you're back online.</div>}

      <div className="panes">
        {left && (
          <aside className="side left" aria-label="Files and people">
            <Files />
            <People />
          </aside>
        )}

        <main className="center">
          {owner && (
            <div className="notice d-flex align-items-center justify-content-center gap-2">
              {owner.userId === user.id ? "This is your own editor. The teacher can see it." : `You're in ${owner.name}'s editor.`}
              <button className="link-btn" onClick={() => client.open("shared")}>Open the {isHost ? "class board" : "teacher's board"}</button>
            </div>
          )}
          {followed && (
            <div className="notice" style={{ background: followed.color, color: "#fff" }}>
              Following {followed.name} <button className="link-btn text-white" onClick={() => client.follow(null)}>Stop</button>
            </div>
          )}

          {file ? (
            <>
              <div className="toolbar">
                <FileCode2 size={16} className="muted flex-shrink-0" aria-hidden="true" />
                <span className="file-name" title={file.name}>{file.name}</span>
                <select className="mini-select" aria-label="Language" value={file.language} disabled={!canEdit} onChange={(e) => client.setLanguage(file.id, e.target.value)}>
                  {Object.entries(LANGUAGES).map(([id, l]) => <option key={id} value={id}>{l.label}</option>)}
                </select>
                <div className="ms-auto d-flex align-items-center gap-1">
                  <IconButton icon={MessageSquarePlus} label="Comment on this line" onClick={startComment} />
                  {canEdit && <IconButton icon={Wand2} label={canFormat(file.language) ? "Format this file" : `Formatting isn't available for ${LANGUAGES[file.language].label}`} disabled={!canFormat(file.language)}
                    onClick={() => editor.current.format().catch((e) => toast.error(`Couldn't format. ${e.message.split("\n")[0]}`))} />}
                  <IconButton icon={Download} label="Download this file" onClick={() => download(file.name.split("/").pop(), text.toString())} />
                  {htmlFiles && <IconButton icon={preview ? X : Eye} label={preview ? "Close preview" : "Preview the page"} active={preview} onClick={() => setPreview(!preview)} />}
                  {canEdit && room.tests.length > 0 && (
                    <Button size="sm" variant="outline-success" disabled={!canRun || Boolean(running) || sending} onClick={() => execute("tests")}><FlaskConical size={14} className="me-1" />Run tests</Button>
                  )}
                  {canEdit && canRun && (
                    <Button size="sm" variant="success" disabled={Boolean(running) || sending} onClick={() => execute("run")} title="Run this file (Ctrl+Enter)">
                      {running || sending ? <Loader2 size={14} className="spin me-1" /> : <Play size={14} className="me-1" fill="currentColor" />}{running || sending ? "Running" : "Run"}
                    </Button>
                  )}
                </div>
              </div>
              <div className="split">
                <div className="editor-box">
                  <CodeEditor key={`${session.doc.clientID}:${file.id}`} ref={editor} session={session} text={text} undoKey={file.id} fileId={file.id} language={file.language}
                    canEdit={canEdit} comments={comments} onCommentClick={onCommentClick} following={following} onStopFollowing={() => client.follow(null)} label={`Code in ${file.name}`} />
                </div>
                {preview && htmlFiles && <Preview file={file} onClose={() => setPreview(false)} />}
              </div>
            </>
          ) : <div className="empty flex-grow-1">No files yet.{canEdit && " Add one from the Files list."}</div>}

          <Bottom tab={bottom} onTab={setBottom} onAskAi={aiAllowed ? () => setRight("ai") : null} />
        </main>

        {active && (
          <aside className="side right" aria-label={active.label}>
            <div className="panel-head">
              <h2>{active.label}</h2>
              <IconButton icon={X} label="Close panel" onClick={() => setRight(null)} />
            </div>
            <active.Panel draft={draft} onDraft={setDraft} openComment={openComment} onShowComment={showComment} file={file} />
          </aside>
        )}
        <nav className="rail" aria-label="Side panels">
          {panels.map(({ id, label, icon }) => (
            <span key={id} className="position-relative">
              <IconButton icon={icon} size={18} label={label} active={right === id} onClick={() => setRight(right === id ? null : id)} />
              {id === "chat" && unread > 0 && <Badge pill bg="danger" className="count">{unread > 9 ? "9+" : unread}</Badge>}
            </span>
          ))}
        </nav>
      </div>
    </div>
  );
};

const Status = ({ status, canEdit }) => (
  <span className={`status ${status}`} role="status">
    <i aria-hidden="true" />
    <span className="d-none d-sm-inline">{status === "online" ? (canEdit ? "Saved" : "View only") : "Offline"}</span>
  </span>
);

const Timer = ({ room }) => {
  const offset = useRoom((s) => s.clockOffset);
  const [now, setNow] = useState(Date.now());
  const { state, startedAt, endedAt, minutes } = room.interview;
  useEffect(() => {
    if (state !== "running") return undefined;
    setNow(Date.now());
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [state]);

  if (state === "waiting") return <span className="timer">{minutes} min</span>;
  if (state === "ended") return <span className="timer">Ended after {duration(new Date(endedAt) - new Date(startedAt))}</span>;
  const leftOver = new Date(startedAt).getTime() + minutes * 60000 - (now + offset);
  return <span className={`timer ${leftOver < 0 ? "over" : leftOver < 5 * 60000 ? "soon" : ""}`} title="Time left" role="timer">{duration(leftOver)}</span>;
};

export default Workspace;
