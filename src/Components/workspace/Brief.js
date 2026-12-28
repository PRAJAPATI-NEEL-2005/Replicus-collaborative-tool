import { useState } from "react";
import { Button, Form } from "react-bootstrap";
import Markdown from "../Markdown";
import { BusyButton, useAction } from "../ui";
import { useClient, useRoom } from "./useRoom";

// The interview question or class task: hosts write it, everyone else reads it
const Brief = ({ word, emptyText }) => {
  const client = useClient();
  const room = useRoom((s) => s.room);
  const [form, setForm] = useState(null);
  const [run, busy] = useAction();
  const { title, text } = room.brief;

  if (form) {
    return (
      <Form className="card-box" onSubmit={async (e) => { e.preventDefault(); if (await run(() => client.change("patch", "", { brief: form }), "Saved")) setForm(null); }}>
        <Form.Control className="mb-2" autoFocus maxLength={120} placeholder="Title" aria-label={`${word} title`} value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} />
        <Form.Control as="textarea" rows={10} maxLength={20000} placeholder={`Describe the ${word}. You can use **bold**, \`code\` and lists.`} aria-label={`${word} text`} value={form.text} onChange={(e) => setForm({ ...form, text: e.target.value })} />
        <div className="d-flex gap-2 mt-2">
          <BusyButton size="sm" type="submit" busy={busy}>Save</BusyButton>
          <Button size="sm" variant="outline-secondary" onClick={() => setForm(null)}>Cancel</Button>
        </div>
      </Form>
    );
  }
  return (
    <section className="mb-4">
      {title && <h3 className="h6">{title}</h3>}
      {text ? <Markdown>{text}</Markdown> : !title && <p className="muted">{emptyText}</p>}
      {room.role === "host" && <Button size="sm" variant="outline-primary" onClick={() => setForm({ title, text })}>{title || text ? `Edit ${word}` : `Write the ${word}`}</Button>}
    </section>
  );
};

export default Brief;
