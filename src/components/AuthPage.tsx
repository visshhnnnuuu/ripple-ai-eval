import { useState } from "react";
import type { FormEvent } from "react";
import { ArrowRight, Check, Eye, EyeOff, LockKeyhole, ShieldCheck } from "lucide-react";
import { post } from "../api";
import type { User } from "../types";
import PasswordRecovery from "./PasswordRecovery";

export default function AuthPage({ onAuthenticated }: { onAuthenticated: (user: User) => void }) {
  const [resetToken, setResetToken] = useState<string | null>(() => new URLSearchParams(window.location.hash.slice(1)).get("resetToken"));
  const [mode, setMode] = useState<"login" | "register" | "recovery">(() => resetToken ? "recovery" : "login");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setError("");
    if (mode === "register" && name.trim().length < 2) return setError("Enter your full name.");
    if (!/^\S+@\S+\.\S+$/.test(email)) return setError("Enter a valid email address.");
    if (password.length < 8) return setError("Password must contain at least 8 characters.");
    setBusy(true);
    try {
      const result = await post<{ user: User }>(`/auth/${mode}`, mode === "login" ? { email, password } : { name, email, password });
      onAuthenticated(result.user);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to sign in.");
    } finally {
      setBusy(false);
    }
  }

  function switchMode(next: "login" | "register" | "recovery") {
    if (next !== "recovery") {
      setResetToken(null);
      if (window.location.hash.includes("resetToken=")) window.history.replaceState(null, "", `${window.location.pathname}${window.location.search}`);
    }
    setMode(next); setError("");
  }

  if (mode === "recovery") return <PasswordRecovery token={resetToken} onBack={() => switchMode("login")} />;

  return (
    <main className="auth-page">
      <section className="auth-visual" aria-label="RIPPLE platform overview">
        <div className="auth-brand"><div className="brand-mark"><i /><i /><i /><b /></div><span>RIPPLE</span><small>v1.0</small></div>
        <div className="auth-copy">
          <div className="status-line"><span className="live-dot" /> LOCAL OBSERVABILITY · ACTIVE</div>
          <h1>Every answer.<br /><em>Accountable.</em></h1>
          <p>A private control layer for AI responses. Detect uncertainty, explain errors, and escalate only when a second look matters.</p>
        </div>
        <div className="ripple-illustration" aria-hidden="true">
          <span className="orbit orbit--1" /><span className="orbit orbit--2" /><span className="orbit orbit--3" /><span className="orbit orbit--4" />
          <span className="ripple-core">R</span><span className="signal signal--a" /><span className="signal signal--b" /><span className="signal signal--c" />
        </div>
        <div className="auth-proof">
          <div><strong>2-tier</strong><span>ADAPTIVE EVALUATION</span></div>
          <div><strong>LOCAL</strong><span>PRIVATE DATA CONTROL</span></div>
          <div><strong>4</strong><span>LANGUAGE SIGNALS</span></div>
        </div>
      </section>

      <section className="auth-form-side">
        <div className="auth-form-wrap">
          <div className="mobile-auth-brand"><div className="brand-mark"><i /><i /><i /><b /></div><span>RIPPLE</span></div>
          <div className="form-heading"><span className="section-kicker">SECURE WORKSPACE</span><h2>{mode === "login" ? "Welcome back" : "Create your workspace"}</h2><p>{mode === "login" ? "Sign in to continue monitoring your AI responses." : "Start with a private, local evaluation workspace."}</p></div>
          <div className="auth-tabs" role="tablist" aria-label="Authentication mode">
            <button role="tab" aria-selected={mode === "login"} className={mode === "login" ? "active" : ""} onClick={() => switchMode("login")}>Sign in</button>
            <button role="tab" aria-selected={mode === "register"} className={mode === "register" ? "active" : ""} onClick={() => switchMode("register")}>Create account</button>
          </div>
          <form onSubmit={submit} noValidate>
            {mode === "register" && <label className="field-label">FULL NAME<div className="input-shell"><input value={name} onChange={(e) => setName(e.target.value)} placeholder="Your name" autoComplete="name" maxLength={80} /></div></label>}
            <label className="field-label">EMAIL ADDRESS<div className="input-shell"><input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" autoComplete="email" /></div></label>
            <label className="field-label">PASSWORD<div className="input-shell"><input type={showPassword ? "text" : "password"} value={password} onChange={(e) => setPassword(e.target.value)} placeholder={mode === "register" ? "At least 8 characters" : "Your password"} autoComplete={mode === "login" ? "current-password" : "new-password"} /><button className="icon-button" type="button" onClick={() => setShowPassword(!showPassword)} aria-label={showPassword ? "Hide password" : "Show password"}>{showPassword ? <EyeOff size={17} /> : <Eye size={17} />}</button></div></label>
            {mode === "login" && <div className="auth-forgot-row"><button type="button" onClick={() => switchMode("recovery")}>Forgot password?</button></div>}
            {error && <div className="form-error" role="alert">{error}</div>}
            <button className="primary-button auth-submit" disabled={busy} type="submit"><span>{busy ? "PLEASE WAIT…" : mode === "login" ? "SIGN IN TO RIPPLE" : "CREATE LOCAL ACCOUNT"}</span>{!busy && <ArrowRight size={17} />}</button>
          </form>
          {mode === "login" && <div className="demo-access"><div><ShieldCheck size={18} /><span><strong>Explore with sample data</strong><small>demo@ripple.local · RippleDemo2026!</small></span></div><button onClick={() => { setEmail("demo@ripple.local"); setPassword("RippleDemo2026!"); setError(""); }}><Check size={15} /> Fill demo login</button></div>}
          <div className="auth-security"><LockKeyhole size={14} /><span>Passwords are bcrypt-hashed. Sessions expire after 7 days.</span></div>
        </div>
        <footer className="auth-footer">SELF-HOSTED · SQLITE · WINDOWS READY</footer>
      </section>
    </main>
  );
}
