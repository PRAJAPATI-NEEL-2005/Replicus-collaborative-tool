import { useRef } from "react";

// A border to drag. "reverse" is for panels that grow when it moves left or up. Double-click goes back to the normal size.
const Splitter = ({ vertical, reverse, value, min, max, normal, onChange, label }) => {
  const start = useRef(null);
  const set = (next) => onChange(Math.round(Math.max(min, Math.min(max, next))));
  const grow = reverse ? -1 : 1;
  const place = (e) => (vertical ? e.clientY : e.clientX);

  return (
    <div className={`splitter ${vertical ? "row-line" : "column-line"}`} role="separator" tabIndex={0} aria-label={label} aria-orientation={vertical ? "horizontal" : "vertical"}
      aria-valuenow={value} aria-valuemin={min} aria-valuemax={max}
      onPointerDown={(e) => { if (e.button) return; e.preventDefault(); e.currentTarget.setPointerCapture(e.pointerId); start.current = { at: place(e), value }; }}
      onPointerMove={(e) => { if (start.current) set(start.current.value + (place(e) - start.current.at) * grow); }}
      onPointerUp={() => { start.current = null; }} onPointerCancel={() => { start.current = null; }}
      onDoubleClick={() => set(normal)}
      onKeyDown={(e) => {
        const step = (vertical ? { ArrowUp: -1, ArrowDown: 1 } : { ArrowLeft: -1, ArrowRight: 1 })[e.key];
        if (!step && e.key !== "Home") return;
        e.preventDefault();
        set(step ? value + step * 24 * grow : normal);
      }} />
  );
};

export default Splitter;
