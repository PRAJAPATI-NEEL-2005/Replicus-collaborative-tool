import { useContext } from "react";
import { Button } from "react-bootstrap";
import { Check, Hand, Pencil } from "lucide-react";
import { AuthContext } from "../../context/AuthContext";
import { Avatar, BusyButton, useAction } from "../ui";
import { useClient, useRoom } from "./useRoom";
import Brief from "./Brief";

const STATUS = { help: ["Needs help", Hand], working: ["Working", Pencil], done: ["Done", Check] };

const Classroom = () => {
  const client = useClient();
  const { user } = useContext(AuthContext);
  const room = useRoom((s) => s.room);
  const owner = useRoom((s) => s.session.owner);
  const [run, busy] = useAction();
  const isHost = room.role === "host";
  const me = room.members.find((m) => m.userId === user.id);

  if (!isHost) {
    return (
      <div className="panel-body">
        <Brief word="task" emptyText="The teacher hasn't set a task yet." />
        <div className="segments mb-3" role="group" aria-label="Which editor to show">
          <button aria-pressed={owner === user.id} onClick={() => client.open(user.id)}>My editor</button>
          <button aria-pressed={owner === "shared"} onClick={() => client.open("shared")}>Teacher's board</button>
        </div>
        <h3 className="h6">How is it going?</h3>
        <div className="d-grid gap-2">
          {Object.entries(STATUS).map(([id, [label, Icon]]) => (
            <Button key={id} size="sm" variant={me?.status === id ? "primary" : "outline-secondary"} aria-pressed={me?.status === id} disabled={busy} onClick={() => run(() => client.change("patch", "/status", { status: id }))}><Icon size={14} className="me-1" />{id === "help" ? "I need help" : label}</Button>
          ))}
        </div>
        <p className="small muted mt-2">Only the teacher sees this.</p>
      </div>
    );
  }

  // People who asked for help come first
  const order = Object.keys(STATUS);
  const students = room.members.filter((m) => m.role !== "host").sort((a, b) => order.indexOf(a.status) - order.indexOf(b.status) || a.name.localeCompare(b.name));
  return (
    <div className="panel-body">
      <Brief word="task" emptyText="No task yet." />
      <section className="card-box mb-3">
        <h3 className="h6">Starting files</h3>
        <p className="small muted">{room.hasStarter ? "Students start with a copy of the files you saved from the board." : "Students start with example code in this room's language. To give them something else, put it on the board and save it here."} This affects students who haven't opened their editor yet.</p>
        <BusyButton size="sm" variant="outline-primary" busy={busy} onClick={() => run(() => client.change("put", "/starter"), "Students will start with the board's files")}>Use the board's files</BusyButton>
      </section>
      <div className="d-flex align-items-center mb-2">
        <h3 className="h6 mb-0">Students ({students.length})</h3>
        <Button size="sm" className="ms-auto" variant={owner === "shared" ? "primary" : "outline-primary"} onClick={() => client.open("shared")}>Class board</Button>
      </div>
      {!students.length && <p className="muted">Share the room's link and students will show up here.</p>}
      <ul className="students">
        {students.map((s) => {
          const [label, Icon] = STATUS[s.status];
          return (
            <li key={s.userId}>
              <button className={`student ${owner === s.userId ? "active" : ""}`} onClick={() => client.open(s.userId)}>
                <Avatar id={s.userId} name={s.name} size={28} online={s.online} />
                <span className="flex-grow-1 text-truncate">{s.name}<small className={`d-block ${s.status}`}><Icon size={12} /> {label}</small></span>
                {s.lastTest && <span className={`tag ${s.lastTest.passed === s.lastTest.total ? "good" : ""}`} title="Tests passed the last time they ran">{s.lastTest.passed}/{s.lastTest.total}</span>}
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
};

export default Classroom;
