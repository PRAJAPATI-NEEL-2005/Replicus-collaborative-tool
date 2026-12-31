import { useContext } from "react";
import { Dropdown, Form } from "react-bootstrap";
import { Minus, Plus, SlidersHorizontal } from "lucide-react";
import { SettingsContext } from "../../context/SettingsContext";
import { EDITOR_THEMES } from "../../lib/editorThemes";
import { IconButton } from "../ui";

const Preferences = () => {
  const { theme, editorTheme, fontSize, tabSize, wrap, sound, change } = useContext(SettingsContext);
  return (
    <Dropdown align="end" autoClose="outside">
      <Dropdown.Toggle as="button" className="icon-btn plain-toggle" aria-label="Editor preferences" data-tip="Editor preferences"><SlidersHorizontal size={16} /></Dropdown.Toggle>
      <Dropdown.Menu className="preferences">
        <h2 className="h6 mb-3">Editor preferences</h2>
        <div className="preference">
          <span>Site</span>
          <div className="segments" role="group" aria-label="Site theme">
            {["light", "dark"].map((id) => <button key={id} aria-pressed={theme === id} onClick={() => change({ theme: id })}>{id === "dark" ? "Dark" : "Light"}</button>)}
          </div>
        </div>
        <div className="preference">
          <label htmlFor="editor-theme">Code colours</label>
          <Form.Select id="editor-theme" size="sm" value={editorTheme} onChange={(e) => change({ editorTheme: e.target.value })}>
            {Object.entries(EDITOR_THEMES).map(([id, { label }]) => <option key={id} value={id}>{label}</option>)}
          </Form.Select>
        </div>
        <div className="preference">
          <span>Font size</span>
          <div className="d-flex align-items-center">
            <IconButton icon={Minus} label="Smaller text" disabled={fontSize <= 11} onClick={() => change({ fontSize: fontSize - 1 })} />
            <output className="number px-1" aria-label="Font size">{fontSize}</output>
            <IconButton icon={Plus} label="Bigger text" disabled={fontSize >= 24} onClick={() => change({ fontSize: fontSize + 1 })} />
          </div>
        </div>
        <div className="preference">
          <span>Indent</span>
          <div className="segments" role="group" aria-label="Spaces for each indent">
            {["auto", 2, 4, 8].map((size) => <button key={size} aria-pressed={tabSize === size} onClick={() => change({ tabSize: size })}>{size === "auto" ? "Auto" : size}</button>)}
          </div>
        </div>
        <Form.Check id="wrap" type="switch" reverse label="Wrap long lines" checked={wrap} onChange={(e) => change({ wrap: e.target.checked })} />
        <Form.Check id="sound" type="switch" reverse label="Typing sounds" checked={sound} onChange={(e) => change({ sound: e.target.checked })} />
      </Dropdown.Menu>
    </Dropdown>
  );
};

export default Preferences;
