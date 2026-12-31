import { useEffect, useState } from "react";
import { Pause, Play } from "lucide-react";
import "./demo.css";

// A drawn example of two people in one room. Nothing here is real or sent anywhere.
const PEOPLE = { maya: { name: "Maya", color: "#0a7f9f" }, leo: { name: "Leo", color: "#7338c4" } };

// Each line has its writer and its coloured pieces
const LINES = [
  ["maya", ["def ", "key"], ["merge", "name"], ["(left, right):"]],
  ["maya", ["    result = []"]],
  ["maya", ["    while ", "key"], ["left "], ["and ", "key"], ["right:"]],
  ["maya", ["        side = left "], ["if ", "key"], ["left["], ["0", "number"], ["] < right["], ["0", "number"], ["] "], ["else ", "key"], ["right"]],
  ["maya", ["        result.append(side.pop("], ["0", "number"], ["))"]],
  ["maya", ["    return ", "key"], ["result + left + right"]],
  null,
  ["leo", ["# Two sorted lists become one", "comment"]],
  ["leo", ["print", "name"], ["(merge(["], ["1", "number"], [", "], ["4", "number"], [", "], ["9", "number"], ["], ["], ["2", "number"], [", "], ["3", "number"], ["]))"]],
];
const lengthOf = (line) => line.slice(1).reduce((sum, [text]) => sum + text.length, 0);
const total = (who) => LINES.filter((l) => l?.[0] === who).reduce((sum, l) => sum + lengthOf(l), 0);
const LEO_STARTS = 45;
const TYPED = Math.max(total("maya"), LEO_STARTS + total("leo"));
const RUN = TYPED + 12;
const OUTPUT = RUN + 14;
const CHAT = OUTPUT + 16;
const END = CHAT + 110;

const Code = ({ step }) => {
  const left = { maya: step, leo: step - LEO_STARTS };
  return LINES.map((line, i) => {
    if (!line) return <span key={i} className="demo-line" />;
    const [who, ...pieces] = line;
    let room = Math.max(0, left[who]);
    const length = lengthOf(line);
    const last = !LINES.slice(i + 1).some((l) => l?.[0] === who);
    const here = left[who] >= 0 && (left[who] < length || (last && left[who] >= length));
    left[who] -= length;
    return (
      <span key={i} className="demo-line">
        {pieces.map(([text, kind], n) => {
          const part = text.slice(0, room);
          room -= part.length;
          return part && <span key={n} className={kind}>{part}</span>;
        })}
        {here && <i className="demo-caret" style={{ "--who": PEOPLE[who].color }}><b>{PEOPLE[who].name}</b></i>}
      </span>
    );
  });
};

const Demo = () => {
  const [still] = useState(() => Boolean(window.matchMedia?.("(prefers-reduced-motion: reduce)").matches));
  const [playing, setPlaying] = useState(!still);
  const [step, setStep] = useState(still ? CHAT : 0);
  useEffect(() => {
    if (!playing) return undefined;
    const timer = setInterval(() => { if (!document.hidden) setStep((s) => (s >= END ? 0 : s + 1)); }, 65);
    return () => clearInterval(timer);
  }, [playing]);

  return (
    <figure className="demo">
      <div role="img" aria-label="Example: Maya and Leo write a Python function together in the same file, each with a named cursor. They run it, both see the output, and Leo says so in the chat.">
        <div className="demo-bar" aria-hidden="true">
          <strong>Sorting practice</strong>
          <span className="demo-faces">{Object.values(PEOPLE).map((p) => <i key={p.name} style={{ background: p.color }}>{p.name[0]}</i>)}</span>
          <span className={`demo-run ${step >= RUN && step < OUTPUT ? "on" : ""}`}><Play size={11} fill="currentColor" />{step >= RUN && step < OUTPUT ? "Running" : "Run"}</span>
        </div>
        <div className="demo-tabs" aria-hidden="true"><span className="on">merge.py</span><span>notes.md</span></div>
        <pre className="demo-code" aria-hidden="true"><Code step={step} /></pre>
        <div className="demo-out" aria-hidden="true"><span>Output</span><code>{step >= OUTPUT ? "[1, 2, 3, 4, 9]" : " "}</code></div>
        <div className={`demo-chat ${step >= CHAT ? "on" : ""}`} aria-hidden="true"><i style={{ background: PEOPLE.leo.color }}>L</i><p>It works! Now try an empty list?</p></div>
      </div>
      <figcaption>
        An example, not a live room
        <button className="link-btn" onClick={() => setPlaying(!playing)}>{playing ? <Pause size={13} /> : <Play size={13} />}{playing ? "Pause" : "Play"}</button>
      </figcaption>
    </figure>
  );
};

export default Demo;
