import { useEffect, useRef } from "react";
import { FileCode2, X } from "lucide-react";
import { IconButton } from "../ui";

const FileTabs = ({ files, fileId, people, onSelect, onClose }) => {
  const list = useRef(null);
  useEffect(() => { list.current.querySelector(".on")?.scrollIntoView({ block: "nearest", inline: "nearest" }); }, [fileId, files.length]);
  const short = (file) => file.name.split("/").pop();
  // Two files with the same name also show their folder
  const label = (file) => (files.some((f) => f !== file && short(f) === short(file)) ? file.name : short(file));

  return (
    <div className="file-tabs" role="group" aria-label="Open files" ref={list}>
      {files.map((file) => (
        <div key={file.id} className={`file-tab ${file.id === fileId ? "on" : ""}`} onAuxClick={(e) => { if (e.button === 1 && files.length > 1) onClose(file.id); }}>
          <button aria-current={file.id === fileId} title={file.name} onClick={() => onSelect(file.id)}>
            <FileCode2 size={14} aria-hidden="true" />{label(file)}
            {people.filter((p) => p.fileId === file.id).map((p) => <i key={p.clientId} className="here" style={{ background: p.color }} title={`${p.name} is here`} />)}
          </button>
          {files.length > 1 && <IconButton icon={X} size={13} label={`Close ${file.name}`} onClick={() => onClose(file.id)} />}
        </div>
      ))}
    </div>
  );
};

export default FileTabs;
