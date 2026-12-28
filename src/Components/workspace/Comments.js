import { useContext, useEffect, useRef, useState } from "react";
import { Button, Form } from "react-bootstrap";
import { Check, RotateCcw, Trash2 } from "lucide-react";
import { AuthContext } from "../../context/AuthContext";
import { api } from "../../api";
import { timeAgo } from "../../lib/time";
import { Avatar, BusyButton, IconButton, useAction } from "../ui";
import { useClient, useRoom } from "./useRoom";
import { commentPosition } from "./CodeEditor";

const Comments = ({ draft, onDraft, openComment, onShowComment }) => {
  const client = useClient();
  const comments = useRoom((s) => s.comments);
  const [showResolved, setShowResolved] = useState(false);
  const [text, setText] = useState("");
  const [run, busy] = useAction();
  const open = comments.filter((c) => !c.resolved);
  const shown = showResolved ? comments.filter((c) => c.resolved) : open;

  const add = async (e) => {
    e.preventDefault();
    const { fileId, anchor, quote } = draft;
    if (!await run(() => api.post(client.docPath("/comments"), { fileId, anchor, quote, text }))) return;
    setText("");
    onDraft(null);
    setShowResolved(false);
  };

  return (
    <div className="panel-body">
      {draft && (
        <Form onSubmit={add} className="card-box mb-3">
          <p className="small mb-2">Comment on line {draft.number} of <strong>{draft.fileName}</strong></p>
          {draft.quote && <pre className="quote">{draft.quote}</pre>}
          <Form.Control as="textarea" rows={3} autoFocus required maxLength={2000} value={text} onChange={(e) => setText(e.target.value)} placeholder="Write a comment" aria-label="Comment" />
          <div className="d-flex gap-2 mt-2">
            <BusyButton size="sm" type="submit" busy={busy} disabled={!text.trim()}>Comment</BusyButton>
            <Button size="sm" variant="outline-secondary" onClick={() => onDraft(null)}>Cancel</Button>
          </div>
        </Form>
      )}
      <p className="small muted">Everyone who can open this code sees its comments.</p>
      <div className="segments mb-3" role="group" aria-label="Which comments to show">
        <button aria-pressed={!showResolved} onClick={() => setShowResolved(false)}>Open ({open.length})</button>
        <button aria-pressed={showResolved} onClick={() => setShowResolved(true)}>Resolved ({comments.length - open.length})</button>
      </div>
      {!shown.length && <p className="muted">{showResolved ? "Nothing resolved yet." : "No open comments. Put the cursor on a line, then use the comment button above the code."}</p>}
      {shown.map((c) => <Comment key={c.id} comment={c} highlighted={openComment === c.id} onShow={onShowComment} />)}
    </div>
  );
};

const Comment = ({ comment, highlighted, onShow }) => {
  const client = useClient();
  const { user } = useContext(AuthContext);
  const session = useRoom((s) => s.session);
  const file = useRoom((s) => s.files.find((f) => f.id === comment.fileId));
  const isHost = useRoom((s) => s.room.role === "host");
  const [reply, setReply] = useState("");
  const [run, busy] = useAction();
  const box = useRef(null);
  useEffect(() => { if (highlighted) box.current.scrollIntoView({ block: "nearest", behavior: "smooth" }); }, [highlighted]);

  const path = client.docPath(`/comments/${comment.id}`);
  const position = file ? commentPosition(session, comment) : null;
  const line = position === null ? null : session.text(comment.fileId).toString().slice(0, position).split("\n").length;

  return (
    <article ref={box} className={`card-box comment ${highlighted ? "highlighted" : ""}`}>
      <div className="message-head">
        <Avatar id={comment.author.userId} name={comment.author.name} size={22} /><strong>{comment.author.name}</strong><time className="muted">{timeAgo(comment.at)}</time>
        <span className="ms-auto d-flex">
          <IconButton icon={comment.resolved ? RotateCcw : Check} size={14} disabled={busy} label={comment.resolved ? "Open again" : "Mark as resolved"} onClick={() => run(() => api.patch(path, { resolved: !comment.resolved }))} />
          {(isHost || comment.author.userId === user.id) && <IconButton icon={Trash2} size={14} disabled={busy} label="Delete comment" onClick={() => run(() => api.delete(path))} />}
        </span>
      </div>
      {file && line ? <button className="link-btn small" onClick={() => onShow(comment)}>{file.name}, line {line}</button> : <span className="small muted">The file was deleted</span>}
      {comment.quote && <pre className="quote">{comment.quote}</pre>}
      <p className="pre-wrap">{comment.text}</p>
      {comment.replies.map((r, i) => <div key={i} className="reply"><strong>{r.name}</strong> <time className="muted small">{timeAgo(r.at)}</time><p className="pre-wrap">{r.text}</p></div>)}
      <form className="d-flex gap-2" onSubmit={async (e) => {
        e.preventDefault();
        if (reply.trim() && await run(() => api.post(`${path}/replies`, { text: reply }))) setReply("");
      }}>
        <Form.Control size="sm" maxLength={2000} value={reply} onChange={(e) => setReply(e.target.value)} placeholder="Reply" aria-label={`Reply to ${comment.author.name}`} />
        {reply.trim() && <BusyButton size="sm" type="submit" busy={busy}>Send</BusyButton>}
      </form>
    </article>
  );
};

export default Comments;
