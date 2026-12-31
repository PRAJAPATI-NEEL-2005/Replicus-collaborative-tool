import { Link } from "react-router-dom";
import { ArrowRight, Check, ClipboardList, Code2, FlaskConical, GitBranch, GraduationCap, History, MessageSquare, MonitorPlay, MousePointer2, Play } from "lucide-react";
import { LANGUAGES } from "../../shared/languages";
import { mark, ThemeButton, useTitle } from "../ui";
import { Brand } from "../TopBar";
import Demo from "./Demo";
import "./landing.css";

const MODES = [
  { kind: "collab", icon: Code2, title: "Pair programming", text: "Open a room, send the link and write together. Follow someone's cursor when they want to show you something.", points: ["Everyone's typing is merged", "Chat and comments on lines", "Hosts choose who can edit"] },
  { kind: "interview", icon: ClipboardList, title: "Coding interviews", text: "The candidate sees the question and the tests when you press start. Your notes stay private.", points: ["Timer and hidden tests", "Private notes and rating", "A report to print or share"] },
  { kind: "classroom", icon: GraduationCap, title: "Programming classes", text: "Set a task, and every student gets their own editor. Step into any of them to help.", points: ["See who needs help", "A shared board for the class", "Starting files for everyone"] },
];

const runnable = Object.values(LANGUAGES).filter((l) => l.runnable).map((l) => l.label);

const FEATURES = [
  { icon: MousePointer2, title: "Two people, one line, no lost letters", text: "Edits are merged as they happen, even when you type in the same place. If your connection drops, keep going. Your changes are sent when it's back.", wide: true },
  { icon: Play, title: "Run it for everyone", text: `${runnable.slice(0, -1).join(", ")} and ${runnable[runnable.length - 1]}. The output shows up for the whole room.` },
  { icon: FlaskConical, title: "Tests with input", text: "Give a program some input, say what it should print, and see what passes." },
  { icon: History, title: "Go back, or play it back", text: "Versions are saved while you work. Restore one, or replay how the code was written, letter by letter.", wide: true },
  { icon: MonitorPlay, title: "Live web preview", text: "HTML, CSS and JavaScript show up beside the code while you type." },
  { icon: MessageSquare, title: "Talk next to the code", text: "Chat with the room, or leave a comment that stays on its line." },
  { icon: GitBranch, title: "In and out of GitHub", text: "Import a public repository or gist. Export as a commit, a gist or a zip." },
];

const Landing = () => {
  useTitle();
  return (
    <div className="page landing">
      <a href="#main" className="skip-link">Skip to the content</a>
      <header className="topbar site-bar">
        <Brand to="/" />
        <nav aria-label="On this page"><a href="#uses">Uses</a><a href="#features">Features</a><a href="#start">How to start</a></nav>
        <div className="ms-auto d-flex align-items-center gap-2">
          <ThemeButton />
          <Link to="/login" className="btn btn-outline-secondary">Log in</Link>
          <Link to="/login?new=1" className="btn btn-primary d-none d-sm-inline-flex">Sign up</Link>
        </div>
      </header>

      <main id="main">
        <section className="hero wrap">
          <div>
            <h1>Write code in the same room, wherever you are</h1>
            <p>Replicus is a shared code editor in your browser. Type together, run the program and talk it through, with nothing to install.</p>
            <div className="hero-actions">
              <Link to="/login?new=1" className="btn btn-primary btn-lg">Open your first room<ArrowRight size={18} /></Link>
              <a href="#uses" className="btn btn-outline-secondary btn-lg">See what it's for</a>
            </div>
          </div>
          <Demo />
        </section>

        <section className="wrap band" id="uses">
          <h2>One editor, three kinds of room</h2>
          <div className="uses">
            {MODES.map(({ kind, icon: Icon, title, text, points }) => (
              <article key={kind} className={`use ${kind}`}>
                <span className={`mode-icon ${kind}`}><Icon size={22} aria-hidden="true" /></span>
                <h3>{title}</h3>
                <p>{text}</p>
                <ul>{points.map((point) => <li key={point}><Check size={16} aria-hidden="true" />{point}</li>)}</ul>
              </article>
            ))}
          </div>
        </section>

        <section className="wrap band" id="features">
          <h2>What you get in every room</h2>
          <div className="features">
            {FEATURES.map(({ icon: Icon, title, text, wide }) => (
              <article key={title} className={wide ? "wide" : ""}><Icon size={22} aria-hidden="true" /><h3>{title}</h3><p>{text}</p></article>
            ))}
          </div>
        </section>

        <section className="wrap band" id="start">
          <h2>Ready in three steps</h2>
          <ol className="steps">
            <li><h3>Make an account</h3><p>Use your email. We send you a code to confirm it.</p></li>
            <li><h3>Create a room</h3><p>Choose what it's for and which language to start with.</p></li>
            <li><h3>Send the link</h3><p>Others log in and land right in your room.</p></li>
          </ol>
        </section>

        <section className="wrap">
          <div className="closing">
            <img src={mark} alt="" />
            <h2>Bring someone along and write something</h2>
            <Link to="/login?new=1" className="btn btn-light btn-lg">Create an account<ArrowRight size={18} /></Link>
          </div>
        </section>
      </main>
      <footer className="wrap landing-foot"><Brand to="/" /><span className="muted">A shared code editor for pairs, interviews and classes.</span></footer>
    </div>
  );
};

export default Landing;
