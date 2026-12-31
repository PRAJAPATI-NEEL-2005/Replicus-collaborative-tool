import { useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { Badge, Button } from "react-bootstrap";
import {
  Bot, ClipboardList, Compass, Crosshair, Download, Eye, FileArchive, FileCode2, FilePlus2, FlaskConical, FolderOpen, GitBranch, GraduationCap, History, Home, Keyboard, Link2,
  Loader2, Maximize2, MessageSquare, MessageSquarePlus, MessageSquareText, Minimize2, Moon, Palette, PanelBottom, Play, Search, Settings, Sun, Wand2, WrapText, X,
} from "lucide-react";
import toast from "react-hot-toast";
import { AuthContext } from "../../context/AuthContext";
import { SettingsContext } from "../../context/SettingsContext";
import { api } from "../../api";
import { copy, download, roomLink } from "../../lib/links";
import { duration } from "../../lib/time";
import { EDITOR_THEMES } from "../../lib/editorThemes";
import { indentSize } from "../../lib/indent";
import { canFormat } from "../../lib/format";
import { isTyping, matches } from "../../lib/keys";
import { readStored, store, useStored } from "../../lib/stored";
import { LANGUAGES } from "../../shared/languages";
import CommandMenu from "../CommandMenu";
import Loading from "../Loading";
import { Avatar, IconButton, Keys, mark, ThemeButton, useAction, useTitle } from "../ui";
import { RoomContext, useClient, useRoom, useRoomClient } from "./useRoom";
import CodeEditor, { commentPosition } from "./CodeEditor";
import Files, { FileDialogs, saveZip } from "./Files";
import FileTabs from "./FileTabs";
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
import Preferences from "./Preferences";
import Shortcuts, { KEYS } from "./Shortcuts";
import Splitter from "./Splitter";
import Tour from "./Tour";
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
        <img src={mark} alt="" width={84} height={84} className="mb-3" />
        <h1 className="h4">{problem.title}</h1>
        <p className="muted">{problem.message}</p>
        {problem.loggedOut ? <Button onClick={logout}>Log in</Button> : <Button onClick={() => navigate("/home")}>Go to my rooms</Button>}
      </div>
    );
  }
  return ready ? <Room /> : <Loading text="Opening the room. This can take a minute if the server was asleep." />;
};

const SIZES = { left: 240, right: 350, bottom: 220, preview: 420 };

const Room = () => {
  const client = useClient();
  const navigate = useNavigate();
  const { theme, editorTheme, wrap, change } = useContext(SettingsContext);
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
  const [bottomOpen, setBottomOpen] = useState(true);
  const [focus, setFocus] = useState(false);
  const [saved, setSizes] = useStored("panelSizes", SIZES);
  const sizes = { ...SIZES, ...saved };
  const resize = (part) => (size) => setSizes({ ...sizes, [part]: size });
  const [dialog, setDialog] = useState(null); // "menu" | "shortcuts", or one about a file: { kind, file }
  const [tour, setTour] = useState(() => wide && !readStored("tourDone", false) && (room.mode !== "interview" || isHost));
  const endTour = useCallback(() => { store("tourDone", true); setTour(false); }, []);
  const [preview, setPreview] = useState(false);
  const [unread, setUnread] = useState(0);
  const [draft, setDraft] = useState(null); // the line a new comment is about
  const [openComment, setOpenComment] = useState(null);
  const [aiOn, setAiOn] = useState(false);

  useEffect(() => { api.get("/api/ai/status").then((s) => setAiOn(s.enabled)).catch(() => {}); }, []);
  useTitle(room.name);

  // Files stay open as tabs until they're closed. Each student's editor has its own.
  const [tabs, setTabs] = useState([]);
  useEffect(() => { setTabs([]); }, [session.owner]);
  useEffect(() => { if (fileId) setTabs((old) => (old.includes(fileId) ? old : [...old, fileId])); }, [fileId, session.owner]);
  const openFiles = tabs.map((id) => files.find((f) => f.id === id)).filter(Boolean);
  const closeTab = (id) => {
    const index = openFiles.findIndex((f) => f.id === id);
    const rest = openFiles.filter((f) => f.id !== id);
    if (id === fileId && rest.length) client.selectFile(rest[Math.min(index, rest.length - 1)].id);
    setTabs(rest.map((f) => f.id));
  };

  const rightRef = useRef(right);
  rightRef.current = right;
  useEffect(() => {
    client.onMessage = (message) => {
      if (rightRef.current === "chat" && !document.hidden) return;
      setUnread((n) => n + 1);
      toast(`${message.name}: ${message.text.slice(0, 80)}`, { icon: <MessageSquare size={17} color="var(--brand)" /> });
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
    room.mode === "interview" && { id: "task", label: "Interview", short: "Interview", icon: ClipboardList, Panel: Task },
    room.mode === "classroom" && { id: "class", label: "Class", short: "Class", icon: GraduationCap, Panel: Classroom },
    { id: "chat", label: "Chat", short: "Chat", icon: MessageSquare, Panel: Chat },
    { id: "comments", label: "Comments", short: "Comments", icon: MessageSquareText, Panel: Comments },
    aiAllowed && { id: "ai", label: "AI helper", short: "AI", icon: Bot, Panel: Ai },
    seesHistory && { id: "history", label: "History", short: "History", icon: History, Panel: VersionHistory },
    isHost && { id: "settings", label: "Room settings", short: "Settings", icon: Settings, Panel: RoomSettings },
  ].filter(Boolean), [room.mode, aiAllowed, seesHistory, isHost]);
  const active = panels.find((p) => p.id === right);

  // ---------- Actions ----------

  const canRun = file && LANGUAGES[file.language]?.runnable;
  const execute = useCallback(async (what) => {
    if (sending || !file) return;
    setBottom(what === "tests" ? "tests" : "output");
    setBottomOpen(true);
    setSending(true);
    await run(() => api.post(client.docPath(what === "tests" ? "/tests/run" : "/run"), { fileId: file.id }));
    setSending(false);
  }, [client, file, run, sending]);

  const mayRun = Boolean(canRun && canEdit && !running && !sending);
  const mayTest = mayRun && room.tests.length > 0;
  const toggleFocus = useCallback(() => {
    setFocus(!focus);
    setBottomOpen(focus);
  }, [focus]);

  // These keys work everywhere on the page. The editor doesn't get them, or it would also add a line for Ctrl+Enter.
  const shortcuts = useRef({});
  shortcuts.current = {
    [KEYS.menu]: () => setDialog("menu"),
    [KEYS.run]: () => mayRun && execute("run"),
    [KEYS.tests]: () => mayTest && execute("tests"),
    [KEYS.files]: () => { setLeft(focus || !left); setFocus(false); },
    [KEYS.bottom]: () => setBottomOpen(!bottomOpen),
    [KEYS.focus]: toggleFocus,
    "Mod+S": () => toast(status === "online" ? "Everything is saved automatically" : "You're offline. Your changes are kept in this tab until you reconnect.", { id: "save" }),
  };
  useEffect(() => {
    const onKey = (e) => {
      const keys = Object.keys(shortcuts.current).find((k) => matches(e, k));
      const busy = document.querySelector(".modal.show, .tour");
      if (keys) {
        e.preventDefault();
        e.stopPropagation();
        if (!busy) shortcuts.current[keys]();
      } else if (e.key === "?" && !busy && !isTyping(e.target)) setDialog("shortcuts");
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, []);

  const share = async () => {
    if (await copy(roomLink(room.roomId))) toast.success(room.locked ? "Link copied. The room is locked, so only members can open it." : "Link copied. Anyone with it can join after logging in.");
    else toast.error(`Couldn't copy. The room ID is ${room.roomId}`);
  };

  const format = () => editor.current.format().catch((e) => toast.error(`Couldn't format. ${e.message.split("\n")[0]}`));
  const save = () => download(file.name.split("/").pop(), text.toString());
  const openPanel = (id) => { setFocus(false); setRight(id); };
  const startComment = () => {
    setDraft({ ...editor.current.currentLine(), fileId: file.id, fileName: file.name });
    openPanel("comments");
  };

  const showComment = useCallback((comment) => {
    client.selectFile(comment.fileId);
    // The editor for that file may still have to open
    setTimeout(() => {
      const index = commentPosition(client.getState().session, comment);
      if (index !== null) editor.current?.show(index);
    }, 50);
  }, [client]);

  const onCommentClick = useCallback((id) => { setOpenComment(id); setFocus(false); setRight("comments"); }, []);
  // The place of the cursor changes with every letter, so only the status bar is drawn again
  const cursorBox = useRef(null);
  const showCursor = useCallback((cursor) => cursorBox.current?.(cursor), []);
  const text = file && session.text(file.id);
  const followed = people.find((p) => p.id === following);
  const htmlFiles = files.some((f) => f.language === "html");
  const owner = room.mode === "classroom" && room.members.find((m) => m.userId === session.owner);

  const commands = () => [
    ...files.map((f) => ({ id: f.id, group: "Go to a file", label: f.name, icon: FileCode2, run: () => { client.selectFile(f.id); setTimeout(() => editor.current?.focus(), 50); } })),
    mayRun && { id: "run", group: "Code", label: "Run this file", icon: Play, keys: KEYS.run, run: () => execute("run") },
    mayTest && { id: "tests", group: "Code", label: "Run the tests", icon: FlaskConical, keys: KEYS.tests, run: () => execute("tests") },
    file && canEdit && canFormat(file.language) && { id: "format", group: "Code", label: "Format this file", icon: Wand2, run: format },
    file && { id: "comment", group: "Code", label: "Comment on this line", icon: MessageSquarePlus, run: startComment },
    file && { id: "download", group: "Code", label: "Download this file", icon: Download, run: save },
    canEdit && { id: "new", group: "Files", label: "New file", icon: FilePlus2, run: () => setDialog({ kind: "new" }) },
    { id: "zip", group: "Files", label: "Download everything as a zip", icon: FileArchive, run: () => saveZip(client) },
    { id: "github", group: "Files", label: "GitHub import and export", icon: GitBranch, run: () => setDialog({ kind: "github" }) },
    ...panels.map((p) => ({ id: `panel-${p.id}`, group: "Open", label: p.label, icon: p.icon, run: () => openPanel(p.id) })),
    htmlFiles && { id: "preview", group: "Open", label: preview ? "Close the web preview" : "Web preview", icon: Eye, run: () => setPreview(!preview) },
    ...room.members.filter((m) => m.userId !== user.id && people.some((p) => p.id === m.userId)).map((m) => ({ id: `follow-${m.userId}`, group: "Room", label: `Follow ${m.name}`, icon: Crosshair, run: () => client.follow(m.userId) })),
    { id: "share", group: "Room", label: "Copy the room's link", icon: Link2, run: share },
    { id: "home", group: "Room", label: "Go to my rooms", icon: Home, run: () => navigate("/home") },
    { id: "focus", group: "View", label: focus ? "Leave focus mode" : "Focus mode", icon: focus ? Minimize2 : Maximize2, keys: KEYS.focus, run: toggleFocus },
    { id: "files", group: "View", label: left ? "Hide files" : "Show files", icon: FolderOpen, keys: KEYS.files, run: shortcuts.current[KEYS.files] },
    { id: "bottom", group: "View", label: bottomOpen ? "Hide the output" : "Show the output", icon: PanelBottom, keys: KEYS.bottom, run: () => setBottomOpen(!bottomOpen) },
    { id: "wrap", group: "View", label: wrap ? "Don't wrap long lines" : "Wrap long lines", icon: WrapText, run: () => change({ wrap: !wrap }) },
    { id: "theme", group: "View", label: theme === "dark" ? "Use light theme" : "Use dark theme", icon: theme === "dark" ? Sun : Moon, run: () => change({ theme: theme === "dark" ? "light" : "dark" }) },
    ...Object.entries(EDITOR_THEMES).filter(([id]) => id !== editorTheme).map(([id, t]) => ({ id: `theme-${id}`, group: "View", label: `Code colours: ${t.label}`, icon: Palette, run: () => change({ editorTheme: id }) })),
    { id: "shortcuts", group: "Help", label: "Keyboard shortcuts", icon: Keyboard, keys: "?", run: () => setDialog("shortcuts") },
    { id: "tour", group: "Help", label: "Show the tour", icon: Compass, run: () => { setFocus(false); setTour(true); } },
  ].filter(Boolean);

  return (
    <div className={`workspace ${focus ? "focus-mode" : ""}`} style={{ "--left": `${sizes.left}px`, "--right": `${sizes.right}px`, "--bottom": `${sizes.bottom}px`, "--preview": `${sizes.preview}px` }}>
      {!focus && <header className="topbar">
        <Link to="/home" className="brand" data-tip="My rooms"><img src={mark} alt="My rooms" /></Link>
        <IconButton icon={FolderOpen} label={left ? "Hide files" : "Show files"} keys={KEYS.files} active={left} onClick={() => setLeft(!left)} />
        <h1 className="room-title" title={room.name}>{room.name}</h1>
        <Status status={status} canEdit={canEdit} />
        {room.interview && <Timer room={room} />}

        <div className="ms-auto d-flex align-items-center gap-2">
          <div className="faces d-none d-md-flex">
            {room.members.filter((m) => m.online && m.userId !== user.id).slice(0, 5).map((m) => <Avatar key={m.userId} id={m.userId} name={m.name} size={28} />)}
          </div>
          <button className="search-trigger d-none d-md-inline-flex" data-tour="menu" onClick={() => setDialog("menu")} aria-label="Open the command menu"><Search size={15} aria-hidden="true" /><span>Search</span><Keys keys={KEYS.menu} /></button>
          <div className="d-flex">
            <ThemeButton />
            <Preferences />
            <IconButton icon={Maximize2} label="Focus mode" keys={KEYS.focus} className="d-none d-lg-inline-flex" onClick={toggleFocus} />
          </div>
          <Button size="sm" data-tour="share" onClick={share}><Link2 size={15} />Share</Button>
        </div>
      </header>}

      {status === "reconnecting" && <div className="notice" role="status">Reconnecting… You can keep typing. Your changes will be sent when you're back online.</div>}

      <div className="panes">
        {left && !focus && (
          <>
            <aside className="side left" aria-label="Files and people" data-tour="files">
              <Files onDialog={setDialog} />
              <People />
            </aside>
            <Splitter label="Width of the files list" value={sizes.left} min={170} max={480} normal={SIZES.left} onChange={resize("left")} />
          </>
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
              <FileTabs files={openFiles} fileId={fileId} people={people} onSelect={(id) => client.selectFile(id)} onClose={closeTab} />
              <div className="toolbar">
                {file.name.includes("/") && <span className="file-path" title={file.name}>{file.name.split("/").slice(0, -1).join(" / ")} /</span>}
                <select className="mini-select" aria-label="Language" value={file.language} disabled={!canEdit} onChange={(e) => client.setLanguage(file.id, e.target.value)}>
                  {Object.entries(LANGUAGES).map(([id, l]) => <option key={id} value={id}>{l.label}</option>)}
                </select>
                <div className="ms-auto d-flex align-items-center gap-1" data-tour="run">
                  <IconButton icon={MessageSquarePlus} label="Comment on this line" onClick={startComment} />
                  {canEdit && <IconButton icon={Wand2} label={canFormat(file.language) ? "Format this file" : `Formatting isn't available for ${LANGUAGES[file.language].label}`} disabled={!canFormat(file.language)} onClick={format} />}
                  <IconButton icon={Download} label="Download this file" onClick={save} />
                  {htmlFiles && <IconButton icon={Eye} label={preview ? "Close preview" : "Preview the page"} active={preview} onClick={() => setPreview(!preview)} />}
                  {focus && <IconButton icon={Minimize2} label="Leave focus mode" keys={KEYS.focus} active onClick={toggleFocus} />}
                  {canEdit && room.tests.length > 0 && (
                    <Button size="sm" variant="outline-success" disabled={!mayTest} data-tip="Run the tests" data-keys={KEYS.tests} onClick={() => execute("tests")}><FlaskConical size={14} />Run tests</Button>
                  )}
                  {canEdit && canRun && (
                    <Button size="sm" variant="success" disabled={!mayRun} onClick={() => execute("run")} data-tip="Run this file" data-keys={KEYS.run}>
                      {running || sending ? <Loader2 size={14} className="spin" /> : <Play size={14} fill="currentColor" />}{running || sending ? "Running" : "Run"}
                    </Button>
                  )}
                </div>
              </div>
              <div className="split">
                <div className="editor-box">
                  <CodeEditor key={`${session.doc.clientID}:${file.id}`} ref={editor} session={session} text={text} undoKey={file.id} fileId={file.id} language={file.language}
                    canEdit={canEdit} comments={comments} onCommentClick={onCommentClick} following={following} onStopFollowing={() => client.follow(null)} onCursor={showCursor} label={`Code in ${file.name}`} />
                </div>
                {preview && htmlFiles && <Splitter reverse label="Width of the preview" value={sizes.preview} min={240} max={1000} normal={SIZES.preview} onChange={resize("preview")} />}
                {preview && htmlFiles && <Preview file={file} onClose={() => setPreview(false)} />}
              </div>
            </>
          ) : <div className="empty flex-grow-1"><p>No files yet.</p>{canEdit && <Button size="sm" onClick={() => setDialog({ kind: "new" })}><FilePlus2 size={15} />Add a file</Button>}</div>}

          {bottomOpen && <Splitter vertical reverse label="Height of the output" value={sizes.bottom} min={110} max={700} normal={SIZES.bottom} onChange={resize("bottom")} />}
          <Bottom tab={bottom} onTab={setBottom} open={bottomOpen} onOpen={setBottomOpen} onAskAi={aiAllowed ? () => openPanel("ai") : null} />
          {file && <StatusBar cursor={cursorBox} language={file.language} onShortcuts={() => setDialog("shortcuts")} />}
        </main>

        {active && !focus && <Splitter reverse label="Width of the side panel" value={sizes.right} min={260} max={680} normal={SIZES.right} onChange={resize("right")} />}
        {active && !focus && (
          <aside className="side right" aria-label={active.label}>
            <div className="panel-head">
              <h2>{active.label}</h2>
              <IconButton icon={X} label="Close panel" onClick={() => setRight(null)} />
            </div>
            <active.Panel draft={draft} onDraft={setDraft} openComment={openComment} onShowComment={showComment} file={file} />
          </aside>
        )}
        {!focus && (
          <nav className="rail" aria-label="Side panels" data-tour="rail">
            {panels.map(({ id, label, short, icon: Icon }) => (
              <button key={id} aria-label={label} aria-pressed={right === id} onClick={() => setRight(right === id ? null : id)}>
                <Icon size={19} aria-hidden="true" /><span>{short}</span>
                {id === "chat" && unread > 0 && <Badge pill bg="danger" className="count">{unread > 9 ? "9+" : unread}</Badge>}
              </button>
            ))}
          </nav>
        )}
      </div>

      <FileDialogs dialog={dialog?.kind ? dialog : null} onHide={() => setDialog(null)} />
      {dialog === "menu" && <CommandMenu commands={commands()} onHide={() => setDialog(null)} />}
      {dialog === "shortcuts" && <Shortcuts onHide={() => setDialog(null)} />}
      {tour && <Tour onEnd={endTour} />}
    </div>
  );
};

const StatusBar = ({ cursor, language, onShortcuts }) => {
  const [at, setAt] = useState({ line: 1, column: 1, selected: 0 });
  const { tabSize, wrap, change } = useContext(SettingsContext);
  useEffect(() => { cursor.current = setAt; return () => { cursor.current = null; }; }, [cursor]);
  return (
    <footer className="status-bar">
      <span>Line {at.line}, column {at.column}{at.selected > 0 && ` (${at.selected} selected)`}</span>
      <span>{indentSize(tabSize, language)} spaces</span>
      <button aria-pressed={wrap} onClick={() => change({ wrap: !wrap })}>Wrap {wrap ? "on" : "off"}</button>
      <button className="ms-auto" onClick={onShortcuts}><Keyboard size={13} aria-hidden="true" />Shortcuts</button>
    </footer>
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
