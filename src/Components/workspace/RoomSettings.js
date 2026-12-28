import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Button, Form } from "react-bootstrap";
import { api } from "../../api";
import { BusyButton, Confirm, useAction } from "../ui";
import { useClient, useRoom } from "./useRoom";

const RoomSettings = () => {
  const client = useClient();
  const navigate = useNavigate();
  const room = useRoom((s) => s.room);
  const [name, setName] = useState(room.name);
  const [deleting, setDeleting] = useState(false);
  const [run, busy] = useAction();
  useEffect(() => setName(room.name), [room.name]);
  const change = (part) => run(() => client.change("patch", "", part));

  return (
    <div className="panel-body">
      <Form className="mb-4" onSubmit={(e) => { e.preventDefault(); change({ name }); }}>
        <Form.Label htmlFor="settings-name">Room name</Form.Label>
        <div className="d-flex gap-2">
          <Form.Control id="settings-name" size="sm" required maxLength={80} value={name} onChange={(e) => setName(e.target.value)} />
          {name.trim() !== room.name && <BusyButton size="sm" type="submit" busy={busy}>Save</BusyButton>}
        </div>
      </Form>

      <Form.Check type="switch" id="settings-locked" label="Lock the room" checked={room.locked} disabled={busy} onChange={(e) => change({ locked: e.target.checked })} />
      <p className="small muted">New people can't join, even with the link. Current members still can.</p>

      <Form.Label htmlFor="settings-role">People who join with the link</Form.Label>
      <Form.Select id="settings-role" size="sm" value={room.defaultRole} disabled={busy} onChange={(e) => change({ defaultRole: e.target.value })}>
        <option value="editor">Can edit</option>
        <option value="viewer">Can only view</option>
      </Form.Select>
      <p className="small muted mt-1">Change this for one person in the People list.</p>

      <Form.Check type="switch" id="settings-ai" label="Allow the AI helper" checked={room.aiEnabled} disabled={busy} onChange={(e) => change({ aiEnabled: e.target.checked })} />
      <p className="small muted">{room.mode === "interview" ? "In interviews only hosts can use it, never the candidate." : room.mode === "classroom" ? "Students get hints, not finished solutions." : "It works if this site has an AI key."}</p>

      {room.banned.length > 0 && (
        <section className="mb-4">
          <h3 className="h6">Removed people</h3>
          <ul className="list-unstyled">
            {room.banned.map((b) => <li key={b.userId} className="d-flex align-items-center mb-1">{b.name}<Button size="sm" variant="outline-secondary" className="ms-auto" disabled={busy} onClick={() => run(() => client.change("delete", `/banned/${b.userId}`))}>Allow again</Button></li>)}
          </ul>
        </section>
      )}

      {room.isOwner && <Button size="sm" variant="outline-danger" onClick={() => setDeleting(true)}>Delete this room</Button>}
      <Confirm show={deleting} title="Delete this room?" action="Delete room" onHide={() => setDeleting(false)} onConfirm={async () => { await api.delete(client.path()); navigate("/home"); }}>
        <strong>{room.name}</strong> and its code, history, comments and notes will be deleted for everyone. This can't be undone.
      </Confirm>
    </div>
  );
};

export default RoomSettings;
