import { useEffect, useState } from "react";
import { ExternalLink, RefreshCw, X } from "lucide-react";
import { buildPreview } from "../../lib/preview";
import { IconButton } from "../ui";
import { useRoom } from "./useRoom";

// Shows the room's web page. The sandbox keeps its scripts away from this site and the user's login.
const Preview = ({ file, onClose }) => {
  const session = useRoom((s) => s.session);
  const files = useRoom((s) => s.files);
  const pages = files.filter((f) => f.language === "html");
  const [chosen, setChosen] = useState(null);
  const [page, setPage] = useState({ html: "", version: 0 });

  // The open page, else the chosen one, else index.html
  const name = (file.language === "html" && file.name) || pages.find((p) => p.name === chosen)?.name || pages.find((p) => /(^|\/)index\.html?$/.test(p.name))?.name || pages[0]?.name;
  useEffect(() => { if (file.language === "html") setChosen(file.name); }, [file.language, file.name]);

  const [refresh, setRefresh] = useState(0);
  useEffect(() => {
    let timer;
    const draw = () => setPage((old) => {
      const html = buildPreview(session.contents(), name);
      return html === old.html && !refresh ? old : { html, version: old.version + 1 };
    });
    const later = () => { clearTimeout(timer); timer = setTimeout(draw, 700); };
    draw();
    session.files.observeDeep(later);
    return () => { clearTimeout(timer); session.files.unobserveDeep(later); };
  }, [session, name, refresh]);

  return (
    <div className="preview">
      <div className="toolbar">
        <ExternalLink size={14} className="muted" aria-hidden="true" /><span className="file-name">{name}</span>
        <span className="ms-auto d-flex">
          <IconButton icon={RefreshCw} label="Reload the page" onClick={() => setRefresh((n) => n + 1)} />
          <IconButton icon={X} label="Close preview" onClick={onClose} />
        </span>
      </div>
      <iframe key={page.version} title={`Preview of ${name}`} sandbox="allow-scripts allow-modals allow-forms" srcDoc={page.html} />
    </div>
  );
};

export default Preview;
