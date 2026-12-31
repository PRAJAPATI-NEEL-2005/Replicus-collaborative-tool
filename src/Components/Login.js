import { useContext, useEffect, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { Form } from "react-bootstrap";
import { ArrowLeft, Eye, EyeOff, Lock, Mail, User, Users } from "lucide-react";
import { AuthContext } from "../context/AuthContext";
import { api } from "../api";
import { safeNext } from "../lib/links";
import { Brand } from "./TopBar";
import { BusyButton, IconButton, ThemeButton, useTitle } from "./ui";
import Demo from "./landing/Demo";
import "./auth.css";

const post = (path, body) => api.post(`/api/auth/${path}`, body);

// The server's short answers, in full sentences
const MESSAGES = {
  "Invalid Credentials": "That email and password don't go together. Check both and try again.",
  "User already exists": "There's already an account with this email. Log in instead.",
  "User not found": "There's no account with this email.",
  "Invalid or expired OTP": "That code is wrong or too old. Check it, or ask for a new one.",
};

// Each step has its own title, fields and action. A step returns the next one.
const Login = () => {
  const { login } = useContext(AuthContext);
  const params = new URLSearchParams(useLocation().search);
  const next = safeNext(params.get("next"));
  const [step, setStep] = useState(params.has("new") ? "signup" : "login");
  const [form, setForm] = useState({ name: "", email: "", password: "", code: "", newPassword: "" });
  const [busy, setBusy] = useState(false);
  const [slow, setSlow] = useState(false);
  const [problem, setProblem] = useState("");
  const [notice, setNotice] = useState("");

  const go = (to, message = "") => {
    setStep(to);
    setProblem("");
    setNotice(message);
    setForm((old) => ({ ...old, code: to === "newPassword" ? old.code : "" }));
  };
  const email = form.email.trim();
  const enter = async () => {
    const { token, user } = await post("login", { email, password: form.password });
    login(token, user); // App then opens the right page
  };

  const steps = {
    login: {
      title: "Log in", action: "Log in", fields: ["email", "password"],
      submit: enter,
    },
    signup: {
      title: "Create your account", action: "Create account", fields: ["name", "email", "newPasswordForSignup"],
      submit: async () => { await post("signup", { name: form.name.trim(), email, password: form.password }); go("verifySignup"); },
    },
    verifySignup: {
      title: "Check your email", action: "Confirm", fields: ["code"], back: "signup",
      text: <>We sent a 6-character code to <strong>{email}</strong>. It can take a minute, and it may be in your spam folder.</>,
      submit: async () => {
        await post("verify-otp", { email, otp: form.code });
        await enter().catch(() => go("login", "Your email is confirmed. You can log in now."));
      },
      resend: () => post("signup", { name: form.name.trim(), email, password: form.password }),
    },
    forgot: {
      title: "Reset your password", action: "Send the code", fields: ["email"], back: "login",
      text: "Enter the email of your account and we'll send you a code.",
      submit: async () => { await post("forgot-password", { email }); go("verifyReset"); },
    },
    verifyReset: {
      title: "Check your email", action: "Continue", fields: ["code"], back: "forgot",
      text: <>We sent a 6-character code to <strong>{email}</strong>. It can take a minute, and it may be in your spam folder.</>,
      submit: async () => { await post("verify-reset-otp", { email, otp: form.code }); go("newPassword"); },
      resend: () => post("forgot-password", { email }),
    },
    newPassword: {
      title: "Choose a new password", action: "Save password", fields: ["newPassword"], back: "login",
      submit: async () => {
        await post("reset-password", { email, otp: form.code, newPassword: form.newPassword });
        setForm((old) => ({ ...old, password: "", newPassword: "" }));
        go("login", "Your password is changed. Log in with the new one.");
      },
    },
  };
  const current = steps[step];
  useTitle(current.title);

  const run = async (action) => {
    setBusy(true);
    setProblem("");
    setNotice("");
    try {
      await action();
      return true;
    } catch (error) {
      setProblem(MESSAGES[error.message] || error.message);
      return false;
    } finally {
      setBusy(false);
    }
  };
  useEffect(() => {
    if (!busy) return undefined;
    const timer = setTimeout(() => setSlow(true), 4000);
    return () => { clearTimeout(timer); setSlow(false); };
  }, [busy]);

  const field = (name) => ({ value: form[name], onChange: (e) => { const { value } = e.target; setForm((old) => ({ ...old, [name]: value })); } });
  const FIELDS = {
    name: <Field key="name" label="Name" icon={User} autoComplete="name" maxLength={80} autoFocus {...field("name")} />,
    email: <Field key="email" label="Email" icon={Mail} type="email" autoComplete="email" autoFocus={step !== "signup"} {...field("email")} />,
    password: <Password key="password" label="Password" autoComplete="current-password" {...field("password")}
      extra={<button type="button" className="link-btn small" onClick={() => go("forgot")}>Forgot it?</button>} />,
    newPasswordForSignup: <Password key="new" label="Password" autoComplete="new-password" minLength={6} hint="At least 6 characters" {...field("password")} />,
    newPassword: <Password key="reset" label="New password" autoComplete="new-password" minLength={6} hint="At least 6 characters" autoFocus {...field("newPassword")} />,
    code: (
      <Form.Group key="code" className="mb-3" controlId="code">
        <Form.Label>Code</Form.Label>
        <Form.Control className="code-input" autoFocus required autoComplete="one-time-code" autoCapitalize="off" spellCheck={false} minLength={6} maxLength={6} {...field("code")}
          onChange={(e) => { const code = e.target.value.replace(/\s/g, ""); setForm((old) => ({ ...old, code })); }} />
      </Form.Group>
    ),
  };

  return (
    <div className="page auth">
      <section className="auth-side">
        <header className="d-flex align-items-center justify-content-between"><Brand to="/" /><ThemeButton /></header>
        <main className="auth-form">
          {next && (step === "login" || step === "signup") && (
            <p className="invite"><Users size={20} aria-hidden="true" /><span><strong>{next.startsWith("/editor") ? "You have a link to a room" : "Log in to see this report"}</strong>{next.startsWith("/editor") && "Log in or create an account, and it opens right after."}</span></p>
          )}
          {current.back && <button className="link-btn small mb-3" onClick={() => go(current.back)}><ArrowLeft size={14} aria-hidden="true" />Back</button>}
          <h1>{current.title}</h1>
          {current.text && <p className="muted">{current.text}</p>}
          {notice && <p className="alert alert-success py-2" role="status">{notice}</p>}
          {problem && <p className="alert alert-danger py-2" role="alert">{problem}</p>}

          <Form key={step} onSubmit={(e) => { e.preventDefault(); if (!busy) run(current.submit); }}>
            {current.fields.map((name) => FIELDS[name])}
            <BusyButton type="submit" size="lg" className="w-100 mt-2" busy={busy}>{current.action}</BusyButton>
          </Form>
          {slow && <p className="small muted mt-3 mb-0" role="status">The server goes to sleep when nobody uses it. Waking it up can take a minute.</p>}

          {current.resend && <p className="mt-4 mb-0 muted">No code? <button className="link-btn" disabled={busy} onClick={async () => { if (await run(current.resend)) setNotice("We sent a new code. The old one doesn't work any more."); }}>Send a new one</button></p>}
          {step === "login" && <p className="mt-4 mb-0 muted">New here? <button className="link-btn" onClick={() => go("signup")}>Create an account</button></p>}
          {step === "signup" && <p className="mt-4 mb-0 muted">Have an account? <button className="link-btn" onClick={() => go("login")}>Log in</button></p>}
        </main>
        <footer className="small muted"><Link to="/" className="muted">What is Replicus?</Link></footer>
      </section>
      <aside className="auth-show" aria-label="What it looks like"><Demo /></aside>
    </div>
  );
};

const Field = ({ label, icon: Icon, ...props }) => (
  <Form.Group className="mb-3" controlId={`auth-${label.toLowerCase()}`}>
    <Form.Label>{label}</Form.Label>
    <div className="field-icon"><Icon size={17} aria-hidden="true" /><Form.Control size="lg" required {...props} /></div>
  </Form.Group>
);

const Password = ({ label, extra, hint, ...props }) => {
  const [shown, setShown] = useState(false);
  return (
    <Form.Group className="mb-3" controlId="auth-password">
      <div className="d-flex justify-content-between align-items-baseline"><Form.Label>{label}</Form.Label>{extra}</div>
      <div className="field-icon">
        <Lock size={17} aria-hidden="true" />
        <Form.Control size="lg" required type={shown ? "text" : "password"} aria-describedby={hint && "password-hint"} {...props} />
        <IconButton icon={shown ? EyeOff : Eye} label={shown ? "Hide the password" : "Show the password"} className="reveal" onClick={() => setShown(!shown)} />
      </div>
      {hint && <Form.Text id="password-hint" className="muted">{hint}</Form.Text>}
    </Form.Group>
  );
};

export default Login;
