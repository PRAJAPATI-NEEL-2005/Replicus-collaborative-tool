import { useState } from "react";
import { Alert, Button, Form, Modal, Tab, Tabs } from "react-bootstrap";
import toast from "react-hot-toast";
import { exportCommit, exportGist, importFiles } from "../../lib/github";
import { MAX_FILES } from "../../shared/languages";
import { BusyButton, useAction } from "../ui";
import { useClient, useRoom } from "./useRoom";

const GitHubDialog = ({ onHide }) => {
  const client = useClient();
  const canEdit = useRoom((s) => s.canEdit);
  const files = useRoom((s) => s.files);
  const roomName = useRoom((s) => s.room.name);
  const [run, busy] = useAction();

  const [link, setLink] = useState("");
  const [found, setFound] = useState(null);
  // The token lives only here, so closing this dialog forgets it
  const [form, setForm] = useState({ token: "", kind: "commit", repo: "", branch: "", folder: "", message: `Update from Replicus: ${roomName}`, isPublic: false });
  const [result, setResult] = useState("");
  const field = (name) => ({ value: form[name], onChange: (e) => setForm({ ...form, [name]: e.target.value }) });

  const find = async (e) => {
    e.preventDefault();
    setFound(null);
    const answer = await run(() => importFiles(link));
    if (answer) setFound(answer);
  };
  const replaced = found?.files.filter((f) => files.some((old) => old.name === f.name)) || [];
  const tooMany = found && files.length + found.files.length - replaced.length > MAX_FILES;

  const add = () => {
    client.addFiles(found.files);
    toast.success(`${found.files.length} ${found.files.length === 1 ? "file" : "files"} added`);
    onHide();
  };

  const send = async (e) => {
    e.preventDefault();
    setResult("");
    const contents = client.getState().session.contents();
    const url = await run(() => (form.kind === "gist"
      ? exportGist({ token: form.token.trim(), files: contents, description: roomName, isPublic: form.isPublic })
      : exportCommit({ token: form.token.trim(), repoLink: form.repo.trim(), branch: form.branch, folder: form.folder, files: contents, message: form.message })));
    if (url) setResult(url);
  };

  return (
    <Modal show onHide={onHide} centered>
      <Modal.Header closeButton><Modal.Title as="h5">GitHub</Modal.Title></Modal.Header>
      <Modal.Body>
        <Tabs defaultActiveKey={canEdit ? "import" : "export"} className="mb-3">
          {canEdit && (
            <Tab eventKey="import" title="Import">
              <Form onSubmit={find}>
                <Form.Label htmlFor="gh-link">Link to a public repository, folder, file or gist</Form.Label>
                <div className="d-flex gap-2">
                  <Form.Control id="gh-link" value={link} onChange={(e) => setLink(e.target.value)} placeholder="https://github.com/owner/name" />
                  <BusyButton type="submit" busy={busy} disabled={!link.trim()}>Find</BusyButton>
                </div>
              </Form>
              {found && (
                <div className="mt-3">
                  <ul className="small found">{found.files.map((f) => <li key={f.name}>{f.name}</li>)}</ul>
                  {found.skipped > 0 && <p className="small muted">{found.skipped} more files were left out, because a room can have {MAX_FILES}.</p>}
                  {replaced.length > 0 && <Alert variant="warning" className="py-2 small">This replaces the content of {replaced.map((f) => f.name).join(", ")}.</Alert>}
                  {tooMany && <Alert variant="danger" className="py-2 small">That would be more than {MAX_FILES} files. Delete some, or import one folder.</Alert>}
                  <Button onClick={add} disabled={tooMany}>Add {found.files.length} {found.files.length === 1 ? "file" : "files"}</Button>
                </div>
              )}
            </Tab>
          )}
          <Tab eventKey="export" title="Export">
            <Form onSubmit={send}>
              <Form.Group className="mb-3" controlId="gh-token">
                <Form.Label>GitHub access token</Form.Label>
                <Form.Control type="password" autoComplete="off" required {...field("token")} />
                <Form.Text>
                  <a href="https://github.com/settings/personal-access-tokens/new" target="_blank" rel="noreferrer">Create a token</a> with {form.kind === "gist" ? "the Gists permission" : "the Contents permission (read and write) for one repository"}. It goes from your browser straight to GitHub and is forgotten when you close this window.
                </Form.Text>
              </Form.Group>
              <div className="mb-3">
                <Form.Check inline type="radio" name="kind" id="gh-commit" label="Commit to a repository" checked={form.kind === "commit"} onChange={() => setForm({ ...form, kind: "commit" })} />
                <Form.Check inline type="radio" name="kind" id="gh-gist" label="New gist" checked={form.kind === "gist"} onChange={() => setForm({ ...form, kind: "gist" })} />
              </div>
              {form.kind === "commit" ? (
                <>
                  <Form.Control className="mb-2" required placeholder="owner/name" aria-label="Repository" {...field("repo")} />
                  <div className="d-flex gap-2 mb-2">
                    <Form.Control placeholder="Branch (default: main one)" aria-label="Branch" {...field("branch")} />
                    <Form.Control placeholder="Folder (optional)" aria-label="Folder" {...field("folder")} />
                  </div>
                  <Form.Control className="mb-3" required maxLength={200} aria-label="Commit message" {...field("message")} />
                </>
              ) : <Form.Check className="mb-3" id="gh-public" label="Public gist" checked={form.isPublic} onChange={(e) => setForm({ ...form, isPublic: e.target.checked })} />}
              <BusyButton type="submit" busy={busy}>Export {files.length} {files.length === 1 ? "file" : "files"}</BusyButton>
              {result && <Alert variant="success" className="mt-3 mb-0">Done. <a href={result} target="_blank" rel="noreferrer">Open it on GitHub</a></Alert>}
            </Form>
          </Tab>
        </Tabs>
      </Modal.Body>
    </Modal>
  );
};

export default GitHubDialog;
