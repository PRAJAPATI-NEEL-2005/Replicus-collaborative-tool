// Small pieces used on several pages
import { useContext, useEffect, useLayoutEffect, useRef, useState } from "react";
import { Button, Modal, Spinner } from "react-bootstrap";
import { Moon, Sun } from "lucide-react";
import toast from "react-hot-toast";
import { SettingsContext } from "../context/SettingsContext";
import { colorOf, initials } from "../lib/colors";
import { keyLabels } from "../lib/keys";
import mark from "./mark.png";

export { mark };

export const Avatar = ({ id, name, size = 30, online }) => (
  <span className="avatar" style={{ width: size, height: size, fontSize: size * 0.4, background: colorOf(id) }} title={name} aria-hidden="true">
    {initials(name)}
    {online !== undefined && <i className={online ? "dot on" : "dot"} />}
  </span>
);

// Its name shows as a tooltip, see Tooltips
export const IconButton = ({ icon: Icon, label, active, className = "", size = 16, keys, side, ...props }) => (
  <button type="button" className={`icon-btn ${active ? "active" : ""} ${className}`} data-tip={label} data-keys={keys} data-side={side} aria-label={label} aria-pressed={active} {...props}>
    <Icon size={size} aria-hidden="true" />
  </button>
);

export const Keys = ({ keys }) => <span className="text-nowrap">{keyLabels(keys).map((key) => <kbd key={key} className="ms-1">{key}</kbd>)}</span>;

export const ThemeButton = () => {
  const { theme, change } = useContext(SettingsContext);
  const dark = theme === "dark";
  return <IconButton icon={dark ? Sun : Moon} label={dark ? "Use light theme" : "Use dark theme"} onClick={() => change({ theme: dark ? "light" : "dark" })} />;
};

// One tooltip for the whole site. Anything with data-tip gets it, on hover and on keyboard focus.
export const Tooltips = () => {
  const [tip, setTip] = useState(null);
  const box = useRef(null);

  useEffect(() => {
    let timer;
    const hide = () => { clearTimeout(timer); setTip(null); };
    const show = (e) => {
      hide();
      const target = e.target.closest?.("[data-tip]");
      if (!target || e.pointerType === "touch" || (e.type === "focusin" && !target.matches(":focus-visible"))) return;
      timer = setTimeout(() => {
        if (!target.isConnected) return;
        const { tip: text, keys, side } = target.dataset;
        setTip({ text, keys, side, at: target.getBoundingClientRect() });
      }, 350);
    };
    const events = { pointerover: show, focusin: show, focusout: hide, pointerdown: hide, keydown: hide, scroll: hide };
    Object.entries(events).forEach(([name, run]) => document.addEventListener(name, run, true));
    return () => { hide(); Object.entries(events).forEach(([name, run]) => document.removeEventListener(name, run, true)); };
  }, []);

  useLayoutEffect(() => {
    if (!tip) return;
    const { offsetWidth: w, offsetHeight: h } = box.current;
    const { at } = tip;
    const below = at.bottom + h + 14 < window.innerHeight;
    const left = tip.side === "left" ? at.left - w - 8 : at.left + at.width / 2 - w / 2;
    const top = tip.side === "left" ? at.top + at.height / 2 - h / 2 : below ? at.bottom + 7 : at.top - h - 7;
    box.current.style.left = `${Math.max(6, Math.min(left, window.innerWidth - w - 6))}px`;
    box.current.style.top = `${top}px`;
  }, [tip]);

  return tip && <div ref={box} className="tip" aria-hidden="true">{tip.text}{tip.keys && <Keys keys={tip.keys} />}</div>;
};

export const useTitle = (title) => {
  useEffect(() => {
    document.title = title ? `${title} · Replicus` : "Replicus";
    return () => { document.title = "Replicus"; };
  }, [title]);
};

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
    {busy && <Spinner size="sm" aria-hidden="true" />}
    {children}
  </Button>
);

export const Confirm = ({ show, title, children, action, variant = "danger", onConfirm, onHide }) => {
  const [run, busy] = useAction();
  return (
    <Modal show={show} onHide={onHide} centered>
      <Modal.Header closeButton><Modal.Title as="h2" className="h5">{title}</Modal.Title></Modal.Header>
      <Modal.Body>{children}</Modal.Body>
      <Modal.Footer>
        <Button variant="outline-secondary" onClick={onHide}>Cancel</Button>
        <BusyButton variant={variant} busy={busy} onClick={async () => { if (await run(onConfirm)) onHide(); }}>{action}</BusyButton>
      </Modal.Footer>
    </Modal>
  );
};
