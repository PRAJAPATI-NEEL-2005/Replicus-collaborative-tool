import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import { Modal } from "react-bootstrap";
import { Search } from "lucide-react";
import { Keys } from "./ui";

// Every word has to appear somewhere in the command
export const findCommands = (commands, query) => {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  return commands.filter(({ label, group, detail = "" }) => words.every((word) => `${label} ${group} ${detail}`.toLowerCase().includes(word)));
};

// Commands: { id, label, group, icon, detail, keys, run }
const CommandMenu = ({ commands, onHide }) => {
  const [query, setQuery] = useState("");
  const [index, setIndex] = useState(0);
  const input = useRef(null);
  const list = useRef(null);
  const chosen = useRef(null); // runs once the menu is gone, so that it can move the focus
  const [open, setOpen] = useState(true);
  const found = useMemo(() => findCommands(commands, query), [commands, query]);
  const at = Math.min(index, found.length - 1);

  useEffect(() => { list.current?.querySelector(".on")?.scrollIntoView({ block: "nearest" }); }, [at, found]);

  const pick = (command) => { chosen.current = command; setOpen(false); };
  const onKeyDown = (e) => {
    const step = { ArrowDown: 1, ArrowUp: -1 }[e.key];
    if (step && found.length) {
      e.preventDefault();
      setIndex((at + step + found.length) % found.length);
    } else if (e.key === "Enter" && !e.nativeEvent.isComposing) {
      e.preventDefault();
      if (found[at]) pick(found[at]);
    }
  };

  return (
    <Modal show={open} onHide={() => setOpen(false)} onEntered={() => input.current?.focus()} onExited={() => { onHide(); chosen.current?.run(); }}
      restoreFocus={!chosen.current} className="command-dialog" aria-label="Command menu">
      <div className="command-search">
        <Search size={18} aria-hidden="true" />
        <input ref={input} autoFocus value={query} onChange={(e) => { setQuery(e.target.value); setIndex(0); }} onKeyDown={onKeyDown} placeholder="Type a command or a name" aria-label="Command"
          role="combobox" aria-expanded="true" aria-controls="commands" aria-activedescendant={found[at] ? `command-${found[at].id}` : undefined} autoComplete="off" />
        <kbd>Esc</kbd>
      </div>
      <ul className="command-list" id="commands" role="listbox" aria-label="Commands" ref={list}>
        {found.map((command, i) => (
          <Fragment key={command.id}>
            {command.group !== found[i - 1]?.group && <li className="command-group" role="presentation">{command.group}</li>}
            <li id={`command-${command.id}`} role="option" aria-selected={i === at} className={`command-item ${i === at ? "on" : ""}`} onPointerMove={() => i !== at && setIndex(i)} onClick={() => pick(command)}>
              <command.icon size={17} aria-hidden="true" />
              <span>{command.label}</span>
              {command.detail && <small>{command.detail}</small>}
              {command.keys && <span className="ms-auto"><Keys keys={command.keys} /></span>}
            </li>
          </Fragment>
        ))}
        {!found.length && <li className="empty py-4">Nothing matches “{query}”.</li>}
      </ul>
    </Modal>
  );
};

export default CommandMenu;
