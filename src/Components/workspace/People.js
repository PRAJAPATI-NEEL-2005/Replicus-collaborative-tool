import { useContext, useState } from "react";
import { Dropdown } from "react-bootstrap";
import { Crosshair, Eye, MoreHorizontal, Pencil, Shield, UserX } from "lucide-react";
import { AuthContext } from "../../context/AuthContext";
import { Avatar, Confirm, IconButton, useAction } from "../ui";
import { useClient, useRoom } from "./useRoom";

const ROLES = { host: ["Host", Shield], editor: ["Can edit", Pencil], viewer: ["Can view", Eye] };

const People = () => {
  const client = useClient();
  const { user } = useContext(AuthContext);
  const room = useRoom((s) => s.room);
  const people = useRoom((s) => s.people);
  const following = useRoom((s) => s.following);
  const [removing, setRemoving] = useState(null);
  const [run, busy] = useAction();
  const isHost = room.role === "host";
  const sorted = [...room.members].sort((a, b) => b.online - a.online || (b.role === "host") - (a.role === "host") || a.name.localeCompare(b.name));

  return (
    <section className="people">
      <div className="panel-head"><h2>People</h2><span className="muted small">{sorted.filter((m) => m.online).length} online</span></div>
      <ul>
        {sorted.map((m) => {
          const isMe = m.userId === user.id;
          const isHere = !isMe && people.some((p) => p.id === m.userId);
          return (
            <li key={m.userId} className={m.online ? "" : "away"}>
              <Avatar id={m.userId} name={m.name} size={26} online={m.online} />
              <span className="flex-grow-1 text-truncate">{m.name}{isMe && " (you)"}<small className="muted d-block">{m.isOwner ? "Owner" : ROLES[m.role][0]}</small></span>
              {isHere && <IconButton icon={Crosshair} size={14} label={following === m.userId ? `Stop following ${m.name}` : `Follow ${m.name}'s cursor`} active={following === m.userId} onClick={() => client.follow(following === m.userId ? null : m.userId)} />}
              {isHost && !isMe && !m.isOwner && (
                <Dropdown align="end">
                  <Dropdown.Toggle as="button" className="icon-btn plain-toggle" disabled={busy} aria-label={`Options for ${m.name}`}><MoreHorizontal size={14} /></Dropdown.Toggle>
                  <Dropdown.Menu>
                    {Object.entries(ROLES).map(([role, [label, Icon]]) => (
                      <Dropdown.Item key={role} active={m.role === role} onClick={() => run(() => client.change("patch", `/members/${m.userId}`, { role }))}><Icon size={14} className="me-2" />{label}</Dropdown.Item>
                    ))}
                    <Dropdown.Divider />
                    <Dropdown.Item className="text-danger" onClick={() => setRemoving(m)}><UserX size={14} className="me-2" />Remove from room</Dropdown.Item>
                  </Dropdown.Menu>
                </Dropdown>
              )}
            </li>
          );
        })}
      </ul>
      <Confirm show={Boolean(removing)} title={`Remove ${removing?.name}?`} action="Remove" onHide={() => setRemoving(null)} onConfirm={() => client.change("delete", `/members/${removing.userId}`)}>
        They'll leave the room now and can't come back with the link. You can allow them again in Room settings.
      </Confirm>
    </section>
  );
};

export default People;
