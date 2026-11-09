import { useEffect, useState } from "react";
import { Check, Database, KeyRound, LogOut, Save, Server, ShieldCheck } from "lucide-react";
import { toast } from "sonner";
import { patch } from "../api";
import type { RuntimeSettings, User } from "../types";

type Props = {
  data: RuntimeSettings | null;
  user: User;
  onSaved: (data: RuntimeSettings) => void;
  onLogout: () => void;
};

export default function SettingsView({ data, user, onSaved, onLogout }: Props) {
  const [lowThreshold, setLowThreshold] = useState(0.35);
  const [highThreshold, setHighThreshold] = useState(0.75);
  const [alertThreshold, setAlertThreshold] = useState(0.7);
  const [autoEscalate, setAutoEscalate] = useState(true);
  const [adaptiveThreshold, setAdaptiveThreshold] = useState(true);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!data) return;
    setLowThreshold(data.cascade?.low_threshold ?? 0.35);
    setHighThreshold(data.cascade?.high_threshold ?? 0.75);
    setAlertThreshold(data.settings.alert_threshold);
    setAutoEscalate(Boolean(data.settings.auto_escalate));
    setAdaptiveThreshold(Boolean(data.settings.adaptive_threshold));
  }, [data]);

  async function save() {
    setSaving(true);
    try {
      const result = await patch<RuntimeSettings>("/settings", {
        low_threshold: lowThreshold,
        high_threshold: highThreshold,
        alert_threshold: alertThreshold,
        auto_escalate: autoEscalate,
        adaptive_threshold: adaptiveThreshold,
      });
      onSaved(result);
      toast.success("Evaluation settings saved");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not save settings");
    } finally {
      setSaving(false);
    }
  }

  const bandWidth = Math.max(0, highThreshold - lowThreshold);
  const agreementPercent = data?.cascade ? `${Math.round(data.cascade.agreement_rate * 100)}%` : "Not calibrated";

  return <div className="settings-page">
    <section className="page-heading">
      <div><span className="section-kicker">WORKSPACE CONTROL</span><h1>Settings</h1><p>Configure the trust cascade and inspect the active runtime provider.</p></div>
    </section>
    <div className="settings-layout">
      <section className="settings-section">
        <header><div><span className="section-kicker">TRUST CASCADE</span><h2>Evaluation policy</h2><p>Clear low/high score boundaries keep the fast local pass and deeper judge in balance.</p></div><ShieldCheck size={22} /></header>
        <div className="setting-row">
          <div><strong>Automatic Tier 2 escalation</strong><p>Send uncertain responses to your configured AI judge.</p></div>
          <button type="button" className={`toggle ${autoEscalate ? "on" : ""}`} role="switch" aria-label="Automatic Tier 2 escalation" aria-checked={autoEscalate} onClick={() => setAutoEscalate(!autoEscalate)}><span /></button>
        </div>
        <div className="setting-row">
          <div><strong>Adaptive threshold band</strong><p>Learn from recent Tier 1/Tier 2 score agreement to adjust how many responses receive a second review.</p></div>
          <button type="button" className={`toggle ${adaptiveThreshold ? "on" : ""}`} role="switch" aria-label="Adaptive escalation threshold" aria-checked={adaptiveThreshold} onClick={() => setAdaptiveThreshold(!adaptiveThreshold)}><span /></button>
        </div>
        <p className="form-hint">Scores at or below the low boundary are treated as low-quality without a judge call; scores at or above the high boundary pass Tier 1. Scores between them are uncertain and escalate when automatic review is on. After at least five Tier 2 comparisons, calibration uses up to the latest {data?.cascade?.window_size ?? 100}; it widens the band on disagreement and narrows it on sustained agreement. Current Tier 1/Tier 2 agreement: {agreementPercent}.</p>
        <div className="range-setting">
          <div><label htmlFor="low-threshold">Low-quality boundary</label><output>{lowThreshold.toFixed(2)}</output></div>
          <p>Below this trust score, Tier 1 flags a poor answer without paying for a second opinion.</p>
          <input id="low-threshold" type="range" min="0.30" max={Math.min(0.85, highThreshold - 0.10)} step="0.01" value={lowThreshold} onChange={(event) => setLowThreshold(Math.min(Number(event.target.value), highThreshold - 0.10))} />
          <div className="range-labels"><span>0.30 · NARROWER BAND</span><span>{Math.min(0.85, highThreshold - 0.10).toFixed(2)} · WIDER BAND</span></div>
        </div>
        <div className="range-setting">
          <div><label htmlFor="high-threshold">Reliable-answer boundary</label><output>{highThreshold.toFixed(2)}</output></div>
          <p>Above this trust score, the local evaluator accepts the result without a judge call.</p>
          <input id="high-threshold" type="range" min={Math.max(0.4, lowThreshold + 0.10)} max="0.95" step="0.01" value={highThreshold} onChange={(event) => setHighThreshold(Math.max(Number(event.target.value), lowThreshold + 0.10))} />
          <div className="range-labels"><span>{Math.max(0.4, lowThreshold + 0.10).toFixed(2)} · NARROWER BAND</span><span>0.95 · WIDER BAND</span></div>
          <small className="band-width">Uncertain band width <strong>{bandWidth.toFixed(2)}</strong></small>
        </div>
        <div className="range-setting">
          <div><label htmlFor="alert">Flagging threshold</label><output>{alertThreshold.toFixed(2)}</output></div>
          <p>Responses below this trust score are marked for review in the dashboard.</p>
          <input id="alert" type="range" min="0.3" max="0.95" step="0.01" value={alertThreshold} onChange={(event) => setAlertThreshold(Number(event.target.value))} />
          <div className="range-labels"><span>0.30 · PERMISSIVE</span><span>0.95 · STRICT</span></div>
        </div>
        <button className="primary-button settings-save" onClick={save} disabled={saving}><Save size={16} />{saving ? "Saving…" : "Save evaluation policy"}</button>
      </section>
      <aside className="runtime-column">
        <section className="runtime-panel">
          <span className="section-kicker">LOCAL RUNTIME</span><h2>System status</h2>
          <div className="runtime-list">
            <div><Server size={17} /><span><strong>Tier 1 engine</strong><small>{data?.runtime.tier1 || "Checking…"}</small></span><i className="status-ok"><Check size={13} /></i></div>
            <div><Database size={17} /><span><strong>Database</strong><small>{data?.runtime.database || "SQLite · local file"}</small></span><i className="status-ok"><Check size={13} /></i></div>
            <div><KeyRound size={17} /><span><strong>Chat / Tier 2 provider</strong><small>{data?.runtime.model || "Checking configuration…"}</small></span><i className={data?.runtime.aiConfigured ? "status-ok" : "status-local"}>{data?.runtime.aiConfigured ? <Check size={13} /> : "LOCAL"}</i></div>
          </div>
          {data?.runtime.aiConfigured ? <p className="runtime-note">{data.runtime.model.startsWith("Manus AI") ? "The built-in Manus AI service is active. Chat prompts and extracted document text are sent to this service and use project credits. Uploaded image bytes stay in private app storage and are not sent to the managed text model." : `The external provider ${data.runtime.model} is active. Prompts and extracted document text are sent to that provider; attached image bytes are transmitted too, and image interpretation requires a vision-capable model.`}</p> : <p className="runtime-note">{data?.runtime.providerMode === "local" ? "AI_PROVIDER=local intentionally disables model requests. Tier 1, SQLite history, and source-grounded local replies remain available." : `No provider is active for AI_PROVIDER=${data?.runtime.providerMode || "auto"}. In Manus-hosted WebDev, choose auto or manus to use built-in AI when credentials are present; on self-hosted installs, configure OPENAI_API_KEY and OPENAI_MODEL on the server.`}</p>}
        </section>
        <section className="account-panel">
          <span className="section-kicker">LOCAL ACCOUNT</span>
          <div className="account-avatar">{user.name.split(" ").map((part) => part[0]).join("").slice(0, 2).toUpperCase()}</div>
          <h2>{user.name}</h2><p>{user.email}</p>
          <button className="secondary-button full-width" onClick={onLogout}><LogOut size={16} />Sign out</button>
        </section>
      </aside>
    </div>
  </div>;
}
