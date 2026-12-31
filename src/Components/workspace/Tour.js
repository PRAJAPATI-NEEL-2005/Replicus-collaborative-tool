import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Button } from "react-bootstrap";

const STEPS = [
  ["files", "Your files", "Add files and folders here, or bring them in from GitHub. Below are the people in the room."],
  ["run", "Run it together", "Everyone in the room sees the output. Input and tests are in the panel under the code."],
  ["rail", "Everything else", "Chat, comments and saved versions open here, beside the code."],
  ["share", "Bring people in", "Send this link. Whoever opens it logs in and lands in this room."],
  ["menu", "Find any action", "Search for files and commands here."],
];

const Tour = ({ onEnd }) => {
  const [steps, setSteps] = useState(null);
  const [index, setIndex] = useState(0);
  const [hole, setHole] = useState(null);
  const card = useRef(null);
  const next = useRef(null);
  const [id, title, text] = steps?.[index] || [];

  // Only about what is on the page, which is known once it has been drawn
  useEffect(() => { setSteps(STEPS.filter(([step]) => document.querySelector(`[data-tour="${step}"]`))); }, []);

  useEffect(() => {
    if (!id) return undefined;
    const measure = () => {
      const target = document.querySelector(`[data-tour="${id}"]`);
      if (target) setHole(target.getBoundingClientRect());
    };
    measure();
    next.current?.focus();
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, [id]);

  // Beside the thing it's about, wherever there's room
  useLayoutEffect(() => {
    if (!hole) return;
    const { offsetWidth: w, offsetHeight: h } = card.current;
    const right = hole.right + w + 28 < window.innerWidth;
    const tall = hole.height > 200;
    const left = tall ? (right ? hole.right + 16 : hole.left - w - 16) : hole.right - w;
    const top = tall ? hole.top + 24 : hole.bottom + 16;
    card.current.style.left = `${Math.max(12, Math.min(left, window.innerWidth - w - 12))}px`;
    card.current.style.top = `${Math.max(12, Math.min(top, window.innerHeight - h - 12))}px`;
  }, [hole]);

  if (!id) return null;
  const last = index === steps.length - 1;
  return (
    <div className="tour" onKeyDown={(e) => {
      if (e.key === "Escape") onEnd();
      if (e.key !== "Tab") return;
      // Keep the focus in the card
      const buttons = [...card.current.querySelectorAll("button")];
      const at = buttons.indexOf(document.activeElement);
      e.preventDefault();
      buttons[(at + (e.shiftKey ? -1 : 1) + buttons.length) % buttons.length].focus();
    }}>
      {hole && <div className="tour-hole" style={{ left: hole.left - 5, top: hole.top - 5, width: hole.width + 10, height: hole.height + 10 }} />}
      <div className="tour-card" ref={card} role="dialog" aria-modal="true" aria-labelledby="tour-title" aria-describedby="tour-text">
        <h2 id="tour-title" className="h6">{title}</h2>
        <p id="tour-text">{text}</p>
        <div className="d-flex align-items-center gap-2">
          <span className="small muted me-auto">{index + 1} of {steps.length}</span>
          {!last && <Button size="sm" variant="outline-secondary" onClick={onEnd}>Skip the tour</Button>}
          <Button size="sm" ref={next} onClick={() => (last ? onEnd() : setIndex(index + 1))}>{last ? "Start coding" : "Next"}</Button>
        </div>
      </div>
    </div>
  );
};

export default Tour;
