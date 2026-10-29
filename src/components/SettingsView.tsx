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
  const [threshold, setThreshold] = useState(0.72);
  const [alertThreshold, setAlertThreshold] = useState(0.7);
  const [autoEscalate, setAutoEscalate] = useState(true);
  const [adaptiveThreshold, setAdaptiveThreshold] = useState(true);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!data) return;
    setThreshold(data.settings.escalation_threshold);
    setAlertThreshold(data.settings.alert_threshold);
    setAutoEscalate(Boolean(data.settings.auto_escalate));
    setAdaptiveThreshold(Boolean(data.settings.adaptive_threshold));
  }, [data]);

  async function save() {
    setSaving(true);
    try {
      const result = await patch<{ settings: RuntimeSettings["settings"] }>("/settings", {
        escalation_threshold: threshold,
        alert_threshold: alertThreshold,
        auto_escalate: autoEscalate,
        adaptive_threshold: adaptiveThreshold,
      });
      if (data) onSaved({ ...data, settings: result.settings });
      toast.success("Evaluation settings saved");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not save settings");
    } finally {
      setSaving(false);
    }
  }

  return <div className="settings-page">
    <section className="page-heading">
      <div><span className="section-kicker">WORKSPACE CONTROL</span><h1>Settings</h1><p>Configure escalation and inspect the active runtime provider.</p></div>
    </section>
    <div className="settings-layout">
      <section className="settings-section">
        <header><div><span className="section-kicker">TRUST CASCADE</span><h2>Evaluation policy</h2><p>Lower confidence scores trigger deeper review when automatic escalation is enabled.</p></div><ShieldCheck size={22} /></header>
        <div className="setting-row">
          <div><strong>Automatic Tier 2 escalation</strong><p>Use your configured AI judge for uncertain responses.</p></div>
          <button type="button" className={`toggle ${autoEscalate ? "on" : ""}`} role="switch" aria-label="Automatic Tier 2 escalation" aria-checked={autoEscalate} onClick={() => setAutoEscalate(!autoEscalate)}><span /></button>
        </div>
        <div className="setting-row">
          <div><strong>Adaptive threshold</strong><p>Learn from recent Tier 1/Tier 2 score agreement to balance review coverage and judge cost.</p></div>
          <button type="button" className={`toggle ${adaptiveThreshold ? "on" : ""}`} role="switch" aria-label="Adaptive escalation threshold" aria-checked={adaptiveThreshold} onClick={() => setAdaptiveThreshold(!adaptiveThreshold)}><span /></button>
        </div>
        <p className="form-hint">Calibration uses the latest 12 completed Tier 2 comparisons and starts after at least five. Frequent score disagreements increase review coverage; sustained agreement gradually reduces unnecessary judge calls. Adjustments are small and stay within 0.30–0.95.</p>
        <div className="range-setting">
          <div><label htmlFor="escalation">Escalation threshold</label><output>{threshold.toFixed(2)}</output></div>
          <p>Responses with confidence below this value are escalated. Current threshold can adapt automatically while calibration is on.</p>
          <input id="escalation" type="range" min="0.3" max="0.95" step="0.01" value={threshold} onChange={(event) => setThreshold(Number(event.target.value))} />
          <div className="range-labels"><span>0.30 · FEWER CALLS</span><span>0.95 · MORE REVIEW</span></div>
        </div>
        <div className="range-setting">
          <div><label htmlFor="alert">Flagging threshold</label><output>{alertThreshold.toFixed(2)}</output></div>
          <p>Responses below this trust score are marked for review.</p>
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
