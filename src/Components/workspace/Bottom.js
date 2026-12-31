import { useState } from "react";
import { Button, Form, Modal } from "react-bootstrap";
import { Bot, Check, ChevronDown, ChevronUp, EyeOff, Pencil, Plus, Trash2, X } from "lucide-react";
import { clock } from "../../lib/time";
import { BusyButton, IconButton, useAction } from "../ui";
import { useClient, useRoom } from "./useRoom";
import CodeEditor from "./CodeEditor";

// Output, input and tests, under the code
const Bottom = ({ tab, onTab, open, onOpen, onAskAi }) => {
  const session = useRoom((s) => s.session);
  const canEdit = useRoom((s) => s.canEdit);
  const running = useRoom((s) => s.running);
  const result = useRoom((s) => s.result);
  const tests = useRoom((s) => s.tests);
  const room = useRoom((s) => s.room);
  const [editing, setEditing] = useState(false);

  const select = (id) => { onTab(id); onOpen(true); };
  const tabs = [["output", "Output"], ["input", "Input"], ["tests", tests ? `Tests ${tests.passed}/${tests.total}` : `Tests${room.tests.length ? ` (${room.tests.length})` : ""}`]];

  return (
    <section className={`bottom ${open ? "" : "shut"}`} aria-label="Output, input and tests">
      <div className="bottom-tabs">
        <div className="d-flex" role="tablist" aria-label="Under the code">
          {tabs.map(([id, label]) => <button key={id} role="tab" aria-selected={open && tab === id} onClick={() => select(id)}>{label}</button>)}
        </div>
        {running && <span className="muted small ms-2">{running} is running the code…</span>}
        <span className="ms-auto d-flex">
          {onAskAi && result && tab === "output" && <button className="link-btn small" onClick={onAskAi}><Bot size={14} /> Explain</button>}
          {room.canManageTests && tab === "tests" && <button className="link-btn small" onClick={() => setEditing(true)}><Pencil size={13} /> Edit tests</button>}
          <IconButton icon={open ? ChevronDown : ChevronUp} label={open ? "Hide this panel" : "Show this panel"} keys="Mod+J" onClick={() => onOpen(!open)} />
        </span>
      </div>
      {open && (
        <div className="bottom-body" role="tabpanel">
          {tab === "output" && (result ? (
            <>
              <pre className={result.failed ? "failed" : ""}>{result.output || "(The program printed nothing.)"}</pre>
              <p className="muted small mb-0">{result.fileName}, run by {result.name} at {clock(result.at)}{result.cpuTime ? ` · ${result.cpuTime} s` : ""}{result.memory ? ` · ${result.memory} KB` : ""}</p>
            </>
          ) : <p className="muted mb-0">Run the open file to see what it prints here. Everyone in the room sees it.</p>)}

          {/* The key makes a new editor when another document is opened */}
          {tab === "input" && <CodeEditor key={session.doc.clientID} small session={session} text={session.stdin} undoKey="stdin" canEdit={canEdit} label="Program input" placeholder="What the program reads from its input. Shared with everyone here." />}

          {tab === "tests" && <TestList tests={room.tests} run={tests} canManage={room.canManageTests} waiting={room.interview?.state === "waiting"} onAdd={() => setEditing(true)} />}
        </div>
      )}
      {editing && <TestEditor tests={room.tests} onHide={() => setEditing(false)} />}
    </section>
  );
};

const TestList = ({ tests, run, canManage, waiting, onAdd }) => {
  if (!tests.length) {
    return <div className="muted">{waiting ? "Tests appear when the interview starts." : "No tests yet. A test runs the code with some input and checks what it prints."}{canManage && <div className="mt-2"><Button size="sm" variant="outline-primary" onClick={onAdd}><Plus size={14} /> Add tests</Button></div>}</div>;
  }
  return (
    <>
      {run && <p className={`fw-semibold mb-2 ${run.passed === run.total ? "text-success" : "text-danger"}`}>{run.passed} of {run.total} passed <span className="muted small fw-normal">({run.fileName}, run by {run.name} at {clock(run.at)})</span></p>}
      <ul className="tests">
        {tests.map((test) => {
          const result = run?.results.find((r) => r.id === test.id);
          return (
            <li key={test.id}>
              <details>
                <summary>
                  {result ? (result.passed ? <Check size={15} className="text-success" aria-label="Passed" /> : <X size={15} className="text-danger" aria-label="Failed" />) : <i className="dot" />}
                  {test.name}{test.hidden && <EyeOff size={13} className="muted ms-1" aria-label="Hidden test" />}
                </summary>
                {test.input === undefined ? <p className="muted small mb-0">This is a hidden test. You can only see whether it passes.</p> : (
                  <div className="test-parts">
                    <div><small>Input</small><pre>{test.input || "(none)"}</pre></div>
                    <div><small>Expected</small><pre>{test.expected || "(nothing)"}</pre></div>
                    {result && <div><small>Got</small><pre className={result.passed ? "" : "failed"}>{result.output || "(nothing)"}</pre></div>}
                  </div>
                )}
              </details>
            </li>
          );
        })}
      </ul>
    </>
  );
};

let lastKey = 0;
const TestEditor = ({ tests, onHide }) => {
  const client = useClient();
  const blank = () => ({ key: ++lastKey, name: "", input: "", expected: "", hidden: false });
  const [rows, setRows] = useState(() => (tests.length ? tests.map((t) => ({ ...t, key: ++lastKey })) : [blank()]));
  const [run, busy] = useAction();
  const edit = (key, part) => setRows(rows.map((r) => (r.key === key ? { ...r, ...part } : r)));

  const save = async (e) => {
    e.preventDefault();
    const body = rows.map(({ key, name, ...test }, i) => ({ ...test, name: name.trim() || `Test ${i + 1}` }));
    if (await run(() => client.change("put", "/tests", { tests: body }), "Tests saved")) onHide();
  };
  return (
    <Modal show onHide={onHide} size="lg" centered scrollable>
      <Form onSubmit={save} className="d-flex flex-column overflow-hidden">
        <Modal.Header closeButton><Modal.Title as="h5">Tests</Modal.Title></Modal.Header>
        <Modal.Body>
          <p className="muted small">Each test gives the program some input and compares what it prints. Spaces at the end of lines are ignored. Every test counts as one run against the daily limit.</p>
          {rows.map((row, i) => (
            <fieldset key={row.key} className="test-edit">
              <div className="d-flex align-items-center gap-2 mb-2">
                <Form.Control size="sm" maxLength={80} placeholder={`Test ${i + 1}`} aria-label={`Name of test ${i + 1}`} value={row.name} onChange={(e) => edit(row.key, { name: e.target.value })} />
                <Form.Check id={`hidden-${row.key}`} className="text-nowrap small" label="Hidden" title="Others see only whether it passes" checked={row.hidden} onChange={(e) => edit(row.key, { hidden: e.target.checked })} />
                <IconButton icon={Trash2} label={`Delete test ${i + 1}`} onClick={() => setRows(rows.filter((r) => r !== row))} />
              </div>
              <div className="d-flex gap-2">
                <Form.Control as="textarea" rows={3} maxLength={10000} className="mono" placeholder="Input" aria-label={`Input of test ${i + 1}`} value={row.input} onChange={(e) => edit(row.key, { input: e.target.value })} />
                <Form.Control as="textarea" rows={3} maxLength={10000} className="mono" placeholder="Expected output" aria-label={`Expected output of test ${i + 1}`} value={row.expected} onChange={(e) => edit(row.key, { expected: e.target.value })} />
              </div>
            </fieldset>
          ))}
          <Button size="sm" variant="outline-primary" disabled={rows.length >= 10} onClick={() => setRows([...rows, blank()])}><Plus size={14} /> Add a test</Button>
        </Modal.Body>
        <Modal.Footer>
          <Button variant="outline-secondary" onClick={onHide}>Cancel</Button>
          <BusyButton type="submit" busy={busy}>Save tests</BusyButton>
        </Modal.Footer>
      </Form>
    </Modal>
  );
};

export default Bottom;
