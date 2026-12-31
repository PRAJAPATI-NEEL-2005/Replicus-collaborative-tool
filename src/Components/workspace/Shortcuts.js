import { Modal } from "react-bootstrap";
import { Keys } from "../ui";

export const KEYS = { menu: "Mod+K", run: "Mod+Enter", tests: "Mod+Shift+Enter", files: "Mod+B", bottom: "Mod+J", focus: "Mod+Shift+F" };

const LIST = [
  ["Open the command menu", KEYS.menu], ["Run the open file", KEYS.run], ["Run the tests", KEYS.tests], ["Show or hide files", KEYS.files],
  ["Show or hide the output", KEYS.bottom], ["Focus mode", KEYS.focus], ["Find in this file", "Mod+F"], ["Undo your own change", "Mod+Z"],
  ["Comment a line out", "Mod+/"], ["Show this list", "?"],
];

const Shortcuts = ({ onHide }) => (
  <Modal show onHide={onHide} centered>
    <Modal.Header closeButton><Modal.Title as="h2" className="h5">Keyboard shortcuts</Modal.Title></Modal.Header>
    <Modal.Body><dl className="shortcuts">{LIST.map(([label, keys]) => <div key={label} style={{ display: "contents" }}><dt>{label}</dt><dd><Keys keys={keys} /></dd></div>)}</dl></Modal.Body>
  </Modal>
);

export default Shortcuts;
