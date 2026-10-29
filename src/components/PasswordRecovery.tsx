import { useState } from "react";
import type { FormEvent } from "react";
import { ArrowLeft, ArrowRight, CheckCircle2, LockKeyhole, Mail, ShieldCheck } from "lucide-react";
import { post } from "../api";

export default function PasswordRecovery({ token, onBack }: { token: string | null; onBack: () => void }) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [notice, setNotice] = useState("");
  const [resetUrl, setResetUrl] = useState("");
  const [emailDeliveryAvailable, setEmailDeliveryAvailable] = useState<boolean | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [complete, setComplete] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setError("");
    setNotice("");
    if (token && password !== confirmation) return setError("The passwords do not match.");
    if (token && password.length < 8) return setError("Use at least 8 characters for your new password.");
    setBusy(true);
    try {
      if (token) {
        const result = await post<{ message: string }>("/auth/reset-password", { token, password });
        setNotice(result.message);
        setComplete(true);
        setResetUrl("");
        window.history.replaceState(null, "", `${window.location.pathname}${window.location.search}`);
      } else {
        const result = await post<{ message: string; resetUrl?: string; emailDeliveryAvailable?: boolean }>("/auth/forgot-password", { email });
        setNotice(result.message);
        setResetUrl(result.resetUrl ? new URL(result.resetUrl, window.location.origin).toString() : "");
        setEmailDeliveryAvailable(result.emailDeliveryAvailable ?? false);
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "The request could not be completed.");
    } finally {
      setBusy(false);
    }
  }

  return <main className="recovery-page">
    <section className="recovery-card">
      <div className="recovery-brand"><div className="brand-mark"><i /><i /><i /><b /></div><span>RIPPLE</span></div>
      <div className="recovery-icon">{complete ? <CheckCircle2 size={23} /> : token ? <LockKeyhole size={22} /> : <Mail size={22} />}</div>
      <span className="section-kicker">ACCOUNT RECOVERY</span>
      <h1>{complete ? "Password updated" : token ? "Choose a new password" : "Reset your password"}</h1>
      <p className="recovery-intro">{complete ? "Your account is secured with your new password. Sign in to return to your private workspace." : token ? "Create a new password for your RIPPLE workspace. Reset links can only be used once and expire after 60 minutes." : "Enter your account email. We return the same confirmation whether or not it matches an account."}</p>

      {notice && <div className="recovery-notice" role="status"><CheckCircle2 size={17} /><span>{notice}</span></div>}
      {resetUrl && <a className="recovery-dev-link" href={resetUrl}>Open the one-time reset link <ArrowRight size={15} /></a>}
      {!token && emailDeliveryAvailable === false && !resetUrl && <div className="recovery-config-note" role="status"><Mail size={16} /><span>Email recovery is not configured for this workspace. Ask an administrator to enable reset-email delivery.</span></div>}
      {error && <div className="form-error" role="alert">{error}</div>}

      {!complete && <form className="recovery-form" onSubmit={submit}>
        {!token ? <label className="field-label">EMAIL ADDRESS<div className="input-shell"><input type="email" value={email} onChange={(event) => setEmail(event.target.value)} autoComplete="email" placeholder="you@example.com" required /></div></label> : <>
          <label className="field-label">NEW PASSWORD<div className="input-shell"><input type="password" value={password} onChange={(event) => setPassword(event.target.value)} autoComplete="new-password" minLength={8} maxLength={128} placeholder="At least 8 characters" required /></div></label>
          <label className="field-label">CONFIRM PASSWORD<div className="input-shell"><input type="password" value={confirmation} onChange={(event) => setConfirmation(event.target.value)} autoComplete="new-password" minLength={8} maxLength={128} placeholder="Enter it again" required /></div></label>
        </>}
        <button className="primary-button full-width" type="submit" disabled={busy || (!token && !email.trim())}>{busy ? "PLEASE WAIT…" : token ? "UPDATE PASSWORD" : "SEND RESET INSTRUCTIONS"}<ArrowRight size={16} /></button>
      </form>}

      <button className="recovery-back" type="button" onClick={onBack}><ArrowLeft size={15} />{complete ? "Back to sign in" : "Return to sign in"}</button>
      <div className="recovery-security"><ShieldCheck size={15} /> Reset tokens are time-limited, single-use, and stored as hashes.</div>
    </section>
  </main>;
}
