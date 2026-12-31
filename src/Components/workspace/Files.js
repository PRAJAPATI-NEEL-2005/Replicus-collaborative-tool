import { useContext, useState } from "react";
import { Button, Dropdown, Form, Modal } from "react-bootstrap";
import { ChevronDown, ChevronRight, FileArchive, FileCode2, FilePlus2, GitBranch, MoreHorizontal, Pencil, Trash2 } from "lucide-react";
import toast from "react-hot-toast";
import { AuthContext } from "../../context/AuthContext";
import { isValidFileName, LANGUAGES, languageOf, MAX_FILES } from "../../shared/languages";
import { download } from "../../lib/links";
import { Confirm, IconButton } from "../ui";
import { useClient, useRoom } from "./useRoom";
import GitHubDialog from "./GitHubDialog";

// Turns "src/a.js" names into nested folders
export const buildTree = (files) => {
  const root = { folders: new Map(), files: [] };
  files.forEach((file) => {
    const parts = file.name.split("/");
    let folder = root;
    parts.slice(0, -1).forEach((part, i) => {
      if (!folder.folders.has(part)) folder.folders.set(part, { path: parts.slice(0, i + 1).join("/"), folders: new Map(), files: [] });
      folder = folder.folders.get(part);
    });
    folder.files.push({ ...file, short: parts[parts.length - 1] });
  });
  return root;
};

const downloadZip = async (client) => {
  const { session, room } = client.getState();
  const { strToU8, zipSync } = await import("fflate");
  const entries = session.contents().map((f) => [f.name, strToU8(f.content)]);
  download(`${room.name.replace(/[^\w-]+/g, "-") || "room"}.zip`, zipSync(Object.fromEntries(entries)), "application/zip");
};
export const saveZip = (client) => downloadZip(client).catch(() => toast.error("Couldn't make the zip."));

// dialog: { kind: "new" | "rename" | "delete" | "github", file }
export const FileDialogs = ({ dialog, onHide }) => {
  const client = useClient();
  const files = useRoom((s) => s.files);
  return (
    <>
      {(dialog?.kind === "new" || dialog?.kind === "rename") && <NameDialog file={dialog.file} files={files} onHide={onHide} />}
      {dialog?.kind === "github" && <GitHubDialog onHide={onHide} />}
      <Confirm show={dialog?.kind === "delete"} title="Delete this file?" action="Delete file" onHide={onHide} onConfirm={async () => client.deleteFile(dialog.file.id)}>
        <strong>{dialog?.file?.name}</strong> will be deleted for everyone in the room. You can bring it back from History if a version was saved with it.
      </Confirm>
    </>
  );
};

const Files = ({ onDialog }) => {
  const client = useClient();
  const { user } = useContext(AuthContext);
  const files = useRoom((s) => s.files);
  const fileId = useRoom((s) => s.fileId);
  const canEdit = useRoom((s) => s.canEdit);
  const people = useRoom((s) => s.people);
  const [closed, setClosed] = useState(() => new Set());

  const toggle = (path) => setClosed((old) => {
    const next = new Set(old);
    if (!next.delete(path)) next.add(path);
    return next;
  });

  const renderFolder = (folder, depth) => (
    <>
      {[...folder.folders].map(([name, child]) => {
        const isClosed = closed.has(child.path);
        return (
          <li key={child.path}>
            <button className="tree-row" style={{ paddingLeft: 8 + depth * 14 }} aria-expanded={!isClosed} onClick={() => toggle(child.path)}>
              {isClosed ? <ChevronRight size={14} /> : <ChevronDown size={14} />}{name}
            </button>
            {!isClosed && <ul>{renderFolder(child, depth + 1)}</ul>}
          </li>
        );
      })}
      {folder.files.map((file) => (
        <li key={file.id} className={`tree-file ${file.id === fileId ? "active" : ""}`}>
          <button className="tree-row" style={{ paddingLeft: 8 + depth * 14 }} aria-current={file.id === fileId} onClick={() => client.selectFile(file.id)}>
            <FileCode2 size={14} /><span className="text-truncate">{file.short}</span>
            {people.filter((p) => p.fileId === file.id && p.id !== user.id).map((p) => <i key={p.clientId} className="here" style={{ background: p.color }} title={`${p.name} is here`} />)}
          </button>
          {canEdit && (
            <Dropdown align="end">
              <Dropdown.Toggle as="button" className="icon-btn plain-toggle" aria-label={`Options for ${file.name}`}><MoreHorizontal size={14} /></Dropdown.Toggle>
              <Dropdown.Menu>
                <Dropdown.Item onClick={() => onDialog({ kind: "rename", file })}><Pencil size={14} className="me-2" />Rename or move</Dropdown.Item>
                <Dropdown.Item className="text-danger" onClick={() => onDialog({ kind: "delete", file })}><Trash2 size={14} className="me-2" />Delete</Dropdown.Item>
              </Dropdown.Menu>
            </Dropdown>
          )}
        </li>
      ))}
    </>
  );

  return (
    <section className="files">
      <div className="panel-head">
        <h2>Files</h2>
        {canEdit && <IconButton icon={FilePlus2} label="New file" disabled={files.length >= MAX_FILES} onClick={() => onDialog({ kind: "new" })} />}
        <IconButton icon={FileArchive} label="Download all as a zip" onClick={() => saveZip(client)} />
        <IconButton icon={GitBranch} label="GitHub import and export" onClick={() => onDialog({ kind: "github" })} />
      </div>
      <ul className="tree">{renderFolder(buildTree(files), 0)}</ul>
    </section>
  );
};

const NameDialog = ({ file, files, onHide }) => {
  const client = useClient();
  const [name, setName] = useState(file?.name || "");
  const [starter, setStarter] = useState(true);
  const clean = name.trim();
  const problem = !clean ? "" : !isValidFileName(clean) ? "Use letters, numbers, dots, dashes and spaces. Put / between folders."
    : files.some((f) => f.name === clean && f.id !== file?.id) ? "There's already a file with this name." : "";
  const language = languageOf(clean);

  const submit = (e) => {
    e.preventDefault();
    if (!clean || problem) return;
    if (file) client.renameFile(file.id, clean);
    else client.addFiles([{ name: clean, content: starter ? LANGUAGES[language].template : "" }]);
    onHide();
  };
  return (
    <Modal show onHide={onHide} centered>
      <Form onSubmit={submit}>
        <Modal.Header closeButton><Modal.Title as="h5">{file ? "Rename or move file" : "New file"}</Modal.Title></Modal.Header>
        <Modal.Body>
          <Form.Label htmlFor="file-name">Name</Form.Label>
          <Form.Control id="file-name" autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder="src/helpers.py" isInvalid={Boolean(problem)} />
          <Form.Control.Feedback type="invalid">{problem}</Form.Control.Feedback>
          {!file && <Form.Check id="starter" className="mt-3" label={`Start with ${LANGUAGES[language].label} example code`} checked={starter} onChange={(e) => setStarter(e.target.checked)} />}
        </Modal.Body>
        <Modal.Footer>
          <Button variant="outline-secondary" onClick={onHide}>Cancel</Button>
          <Button type="submit" disabled={!clean || Boolean(problem)}>{file ? "Save" : "Add file"}</Button>
        </Modal.Footer>
      </Form>
    </Modal>
  );
};

export default Files;
