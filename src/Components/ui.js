// Small pieces used on several pages
import { useState } from "react";
import { Button, Modal, Spinner } from "react-bootstrap";
import toast from "react-hot-toast";
import { colorOf, initials } from "../lib/colors";

export const Avatar = ({ id, name, size = 30, online }) => (
  <span className="avatar" style={{ width: size, height: size, fontSize: size * 0.4, background: colorOf(id) }} title={name} aria-hidden="true">
    {initials(name)}
    {online !== undefined && <i className={online ? "dot on" : "dot"} />}
  </span>
);

export const IconButton = ({ icon: Icon, label, active, className = "", size = 16, ...props }) => (
  <button type="button" className={`icon-btn ${active ? "active" : ""} ${className}`} title={label} aria-label={label} aria-pressed={active} {...props}>
    <Icon size={size} />
  </button>
);

// Runs an action, shows its error, and says whether it's still busy
export const useAction = () => {
  const [busy, setBusy] = useState(false);
  const run = async (action, done) => {
    setBusy(true);
    try {
      const result = await action();
      if (done) toast.success(done);
      return result ?? true;
    } catch (error) {
      toast.error(error.message);
      return false;
    } finally {
      setBusy(false);
    }
  };
  return [run, busy];
};

export const BusyButton = ({ busy, children, ...props }) => (
  <Button {...props} disabled={busy || props.disabled}>
    {busy && <Spinner size="sm" className="me-2" aria-hidden="true" />}
    {children}
  </Button>
);

export const Confirm = ({ show, title, children, action, variant = "danger", onConfirm, onHide }) => {
  const [run, busy] = useAction();
  return (
    <Modal show={show} onHide={onHide} centered>
      <Modal.Header closeButton><Modal.Title as="h5">{title}</Modal.Title></Modal.Header>
      <Modal.Body>{children}</Modal.Body>
      <Modal.Footer>
        <Button variant="outline-secondary" onClick={onHide}>Cancel</Button>
        <BusyButton variant={variant} busy={busy} onClick={async () => { if (await run(onConfirm)) onHide(); }}>{action}</BusyButton>
      </Modal.Footer>
    </Modal>
  );
};
