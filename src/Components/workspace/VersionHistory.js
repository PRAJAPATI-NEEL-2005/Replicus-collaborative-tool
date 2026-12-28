import { useCallback, useEffect, useMemo, useState } from "react";
import { Button, Form, Modal, Spinner } from "react-bootstrap";
import { PlayCircle } from "lucide-react";
import { api } from "../../api";
import { collapse, lineDiff } from "../../lib/diff";
import { timeAgo } from "../../lib/time";
import { BusyButton, Confirm, useAction } from "../ui";
import { useClient, useRoom } from "./useRoom";
import ReplayDialog from "./ReplayDialog";

const VersionHistory = () => {
  const client = useClient();
  const canEdit = useRoom((s) => s.canEdit);
  const owner = useRoom((s) => s.session.owner);
  const changed = useRoom((s) => s.versionsChanged);
  const [versions, setVersions] = useState(null);
  const [label, setLabel] = useState("");
  const [open, setOpen] = useState(null);
  const [replay, setReplay] = useState(false);
  const [run, busy] = useAction();

  const load = useCallback(() => run(async () => setVersions((await api.get(client.docPath("/versions"))).versions)), [client]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { load(); }, [load, owner, changed]);

  const save = async (e) => {
    e.preventDefault();
    if (await run(() => api.post(client.docPath("/versions"), { label }), "Version saved")) setLabel("");
  };

  return (
    <div className="panel-body">
      <Button size="sm" variant="outline-primary" className="w-100 mb-3" onClick={() => setReplay(true)}><PlayCircle size={15} className="me-1" />Replay how it was written</Button>
      {canEdit && (
        <Form onSubmit={save} className="d-flex gap-2 mb-3">
          <Form.Control size="sm" maxLength={80} value={label} onChange={(e) => setLabel(e.target.value)} placeholder="Name this version" aria-label="Name of the new version" />
          <BusyButton size="sm" type="submit" busy={busy} disabled={!label.trim()}>Save</BusyButton>
        </Form>
      )}
      <p className="small muted">A version is also saved automatically every few minutes while people edit.</p>
      {versions && !versions.length && <p className="muted">No versions yet.</p>}
      <ul className="versions">
        {versions?.map((v) => (
          <li key={v.id}><button onClick={() => setOpen(v)}><strong>{v.label || "Automatic"}</strong><small className="muted">{timeAgo(v.at)}{v.author ? ` · ${v.author}` : ""}</small></button></li>
        ))}
      </ul>
      {open && <VersionDialog version={open} canEdit={canEdit} onHide={() => setOpen(null)} />}
      {replay && <ReplayDialog onHide={() => setReplay(false)} />}
    </div>
  );
};

// Shows what restoring a version would change
const VersionDialog = ({ version, canEdit, onHide }) => {
  const client = useClient();
  const [data, setData] = useState(null);
  const [problem, setProblem] = useState("");
  const [confirming, setConfirming] = useState(false);
  useEffect(() => {
    api.get(client.docPath(`/versions/${version.id}`)).then(setData).catch((e) => setProblem(e.message));
  }, [client, version.id]);

  const changes = useMemo(() => {
    if (!data) return [];
    const now = new Map(data.current.map((f) => [f.id, f]));
    const then = new Map(data.files.map((f) => [f.id, f]));
    return [
      ...data.files.map((f) => ({ file: f, before: now.get(f.id)?.content ?? "", after: f.content, note: !now.has(f.id) ? "deleted since then" : now.get(f.id).name !== f.name ? `now called ${now.get(f.id).name}` : "" })),
      ...data.current.filter((f) => !then.has(f.id)).map((f) => ({ file: f, before: f.content, after: "", note: "added since then" })),
    ].filter((c) => c.before !== c.after || c.note);
  }, [data]);

  return (
    <Modal show onHide={onHide} size="lg" centered scrollable>
      <Modal.Header closeButton><Modal.Title as="h5">{version.label || "Automatic version"} <small className="muted fs-6">{new Date(version.at).toLocaleString()}</small></Modal.Title></Modal.Header>
      <Modal.Body>
        {problem && <p className="text-danger">{problem}</p>}
        {!data && !problem && <Spinner size="sm" />}
        {data && !changes.length && <p className="mb-0">This version is the same as the code now.</p>}
        {changes.length > 0 && <p className="small muted">Green lines would come back and red lines would go away if you restore this version.</p>}
        {changes.map((c) => (
          <section key={c.file.id} className="mb-3">
            <h3 className="h6">{c.file.name} {c.note && <small className="muted fw-normal">({c.note})</small>}</h3>
            <pre className="diff">{collapse(lineDiff(c.before, c.after)).map((row, i) => (
              row.kind === "gap" ? <span key={i} className="gap">⋯ {row.count} lines the same</span>
                : <span key={i} className={row.kind}>{{ same: "  ", added: "+ ", removed: "- " }[row.kind]}{row.text}</span>
            ))}</pre>
          </section>
        ))}
      </Modal.Body>
      <Modal.Footer>
        <Button variant="outline-secondary" onClick={onHide}>Close</Button>
        {canEdit && changes.length > 0 && <Button onClick={() => setConfirming(true)}>Restore this version</Button>}
      </Modal.Footer>
      <Confirm show={confirming} title="Restore this version?" action="Restore" variant="primary" onHide={() => setConfirming(false)}
        onConfirm={async () => { await api.post(client.docPath(`/versions/${version.id}/restore`)); onHide(); }}>
        The code changes for everyone in the room. The code as it is now is saved as a version first, so you can go back.
      </Confirm>
    </Modal>
  );
};

export default VersionHistory;
