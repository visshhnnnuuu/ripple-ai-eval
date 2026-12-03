import { useCallback, useEffect, useMemo, useState } from "react";
import type { FormEvent } from "react";
import { Activity, BookOpen, ChevronRight, FileSearch, LayoutDashboard, LogOut, Menu, MessageSquareText, Moon, Plus, Settings, Sun, Trash2, X } from "lucide-react";
import { toast } from "sonner";
import { api, patch, post, remove, uploadFile } from "../api";
import type { ChatDocument, ChatSession, DashboardData, Evaluation, Message, RuntimeSettings, User, View } from "../types";
import Logo from "./Logo";
import ChatView from "./ChatView";
import DashboardView from "./DashboardView";
import EvaluationsView from "./EvaluationsView";
import SettingsView from "./SettingsView";
import Modal from "./Modal";
import EvaluationDetails from "./EvaluationDetails";
import BenchmarkRegistryView from "./BenchmarkRegistryView";

const viewMeta = {
  chat: { label: "Chat workspace", eyebrow: "MONITOR" },
  dashboard: { label: "Dashboard", eyebrow: "ANALYZE" },
  evaluations: { label: "Evaluations", eyebrow: "REVIEW" },
  benchmarks: { label: "Benchmarks", eyebrow: "DATA LIBRARY" },
  settings: { label: "Settings", eyebrow: "CONFIGURE" },
};

export default function Workspace({ user, theme, onTheme, onLogout }: { user: User; theme: string; onTheme: () => void; onLogout: () => void }) {
  const [view, setView] = useState<View>("chat");
  const [sessions, setSessions] = useState<ChatSession[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [documents, setDocuments] = useState<ChatDocument[]>([]);
  const [uploadingFile, setUploadingFile] = useState<string | null>(null);
  const [selectedEvaluation, setSelectedEvaluation] = useState<Evaluation | null>(null);
  const [detailEvaluation, setDetailEvaluation] = useState<Evaluation | null>(null);
  const [loadingChat, setLoadingChat] = useState(false);
  const [sending, setSending] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [newOpen, setNewOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [newTitle, setNewTitle] = useState("");
  const [newContext, setNewContext] = useState("");
  const [creating, setCreating] = useState(false);
  const [dashboard, setDashboard] = useState<DashboardData | null>(null);
  const [dashboardLoading, setDashboardLoading] = useState(false);
  const [evaluations, setEvaluations] = useState<Evaluation[]>([]);
  const [evaluationsLoading, setEvaluationsLoading] = useState(false);
  const [settings, setSettings] = useState<RuntimeSettings | null>(null);
  const activeSession = sessions.find((session) => session.id === activeId) || null;

  const selectSession = useCallback(async (id: string) => {
    setActiveId(id); setLoadingChat(true); setSelectedEvaluation(null); setDocuments([]);
    try {
      const [result, sourceResult] = await Promise.all([
        api<{ session: ChatSession; messages: Message[] }>(`/chat/sessions/${id}`),
        api<{ documents: ChatDocument[] }>(`/chat/sessions/${id}/documents`),
      ]);
      setMessages(result.messages);
      setDocuments(sourceResult.documents);
      const scored = result.messages.filter((message) => message.evaluation);
      setSelectedEvaluation(scored.at(-1)?.evaluation || null);
    } catch (error) { toast.error(error instanceof Error ? error.message : "Could not load conversation"); } finally { setLoadingChat(false); }
  }, []);

  useEffect(() => {
    api<{ sessions: ChatSession[] }>("/chat/sessions").then((result) => {
      setSessions(result.sessions);
      if (result.sessions[0]) selectSession(result.sessions[0].id);
    }).catch((error) => toast.error(error.message));
  }, [selectSession]);

  useEffect(() => {
    if (view === "dashboard") {
      setDashboardLoading(true);
      api<DashboardData>("/dashboard/stats").then(setDashboard).catch((error) => toast.error(error.message)).finally(() => setDashboardLoading(false));
    }
    if (view === "evaluations") {
      setEvaluationsLoading(true);
      api<{ evaluations: Evaluation[] }>("/dashboard/evaluations").then((result) => setEvaluations(result.evaluations)).catch((error) => toast.error(error.message)).finally(() => setEvaluationsLoading(false));
    }
    if (view === "settings") api<RuntimeSettings>("/settings").then(setSettings).catch((error) => toast.error(error.message));
  }, [view]);

  function navigate(next: View) { setView(next); setSidebarOpen(false); }

  async function createSession(event: FormEvent) {
    event.preventDefault();
    if (!newTitle.trim()) return toast.error("Enter a conversation title");
    setCreating(true);
    try {
      const result = await post<{ session: ChatSession }>("/chat/sessions", { title: newTitle, context: newContext });
      setSessions((current) => [result.session, ...current]);
      setMessages([]); setDocuments([]); setActiveId(result.session.id); setSelectedEvaluation(null);
      setNewOpen(false); setNewTitle(""); setNewContext(""); navigate("chat");
      toast.success("Conversation created");
    } catch (error) { toast.error(error instanceof Error ? error.message : "Could not create conversation"); } finally { setCreating(false); }
  }

  async function deleteSession() {
    if (!activeId) return;
    try {
      await remove(`/chat/sessions/${activeId}`);
      const remaining = sessions.filter((session) => session.id !== activeId);
      setSessions(remaining); setDeleteOpen(false); setMessages([]); setActiveId(null); setSelectedEvaluation(null);
      if (remaining[0]) selectSession(remaining[0].id);
      toast.success("Conversation deleted");
    } catch (error) { toast.error(error instanceof Error ? error.message : "Could not delete conversation"); }
  }

  async function saveContext(context: string) {
    if (!activeId) return;
    try {
      const result = await patch<{ session: ChatSession }>(`/chat/sessions/${activeId}`, { context });
      setSessions((current) => current.map((session) => session.id === activeId ? { ...session, context: result.session.context } : session));
      toast.success("Source context saved");
    } catch (error) { toast.error(error instanceof Error ? error.message : "Could not save source"); throw error; }
  }

  async function updateWebSearch(enabled: boolean) {
    if (!activeId) return;
    const sessionId = activeId;
    try {
      const result = await patch<{ session: ChatSession }>(`/chat/sessions/${sessionId}`, { web_search_enabled: enabled });
      setSessions((current) => current.map((session) => session.id === sessionId
        ? { ...session, web_search_enabled: result.session.web_search_enabled }
        : session));
      toast.success(`Web search ${enabled ? "enabled" : "disabled"} for this conversation`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not update web-search setting");
    }
  }

  async function uploadDocument(file: File) {
    if (!activeId || uploadingFile) return;
    setUploadingFile(file.name);
    try {
      const result = await uploadFile<{ document: ChatDocument; truncated: boolean; message: string }>(`/chat/sessions/${activeId}/documents`, file);
      setDocuments((current) => [...current, result.document]);
      toast.success(result.truncated ? "Source added; its text was shortened to the safe extraction limit." : result.message);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "The file could not be read.");
    } finally {
      setUploadingFile(null);
    }
  }

  async function removeDocument(documentId: string) {
    if (!activeId) return;
    try {
      await remove(`/chat/sessions/${activeId}/documents/${documentId}`);
      setDocuments((current) => current.filter((document) => document.id !== documentId));
      toast.success("Source removed from this conversation");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Source could not be removed.");
    }
  }

  async function sendMessage(message: string) {
    if (!activeId || sending) return;
    setSending(true);
    const optimistic: Message = { id: `pending-${Date.now()}`, role: "user", content: message, created_at: new Date().toISOString(), evaluation: null };
    setMessages((current) => [...current, optimistic]);
    try {
      const result = await post<{ userMessage: Message; assistantMessage: Message }>(`/chat/sessions/${activeId}/messages`, { message });
      setMessages((current) => [...current.filter((item) => item.id !== optimistic.id), result.userMessage, result.assistantMessage]);
      setSelectedEvaluation(result.assistantMessage.evaluation);
      setSessions((current) => current.map((session) => session.id === activeId ? { ...session, message_count: (session.message_count || 0) + 1, latest_score: result.assistantMessage.evaluation?.overall, updated_at: new Date().toISOString() } : session));
    } catch (error) {
      setMessages((current) => current.filter((item) => item.id !== optimistic.id));
      toast.error(error instanceof Error ? error.message : "Message could not be sent");
    } finally { setSending(false); }
  }

  async function logout() { try { await post("/auth/logout"); } finally { onLogout(); } }
  const latestScore = useMemo(() => activeSession?.latest_score, [activeSession]);

  return <div className="app-shell">
    {sidebarOpen && <button className="sidebar-backdrop" aria-label="Close navigation" onClick={() => setSidebarOpen(false)} />}
    <aside className={`app-sidebar ${sidebarOpen ? "open" : ""}`}>
      <div className="sidebar-head"><Logo /><button className="icon-button mobile-close" onClick={() => setSidebarOpen(false)} aria-label="Close navigation"><X size={18} /></button></div>
      <nav className="primary-nav" aria-label="Main navigation">
        <span className="nav-label">WORKSPACE</span>
        <button className={view === "chat" ? "active" : ""} onClick={() => navigate("chat")}><MessageSquareText size={17} /><span>Chat</span>{view === "chat" && <ChevronRight size={14} />}</button>
        <button className={view === "dashboard" ? "active" : ""} onClick={() => navigate("dashboard")}><LayoutDashboard size={17} /><span>Dashboard</span>{view === "dashboard" && <ChevronRight size={14} />}</button>
        <button className={view === "evaluations" ? "active" : ""} onClick={() => navigate("evaluations")}><FileSearch size={17} /><span>Evaluations</span>{view === "evaluations" && <ChevronRight size={14} />}</button>
        <button className={view === "benchmarks" ? "active" : ""} onClick={() => navigate("benchmarks")}><BookOpen size={17} /><span>Benchmarks</span>{view === "benchmarks" && <ChevronRight size={14} />}</button>
        <button className={view === "settings" ? "active" : ""} onClick={() => navigate("settings")}><Settings size={17} /><span>Settings</span>{view === "settings" && <ChevronRight size={14} />}</button>
      </nav>
      <div className="sidebar-sessions"><div className="session-list-heading"><span className="nav-label">CONVERSATIONS</span><button className="icon-button" onClick={() => setNewOpen(true)} aria-label="New conversation"><Plus size={16} /></button></div><div className="session-list">{sessions.map((session) => <button key={session.id} className={activeId === session.id && view === "chat" ? "active" : ""} onClick={() => { navigate("chat"); selectSession(session.id); }}><span className="session-icon"><MessageSquareText size={14} /></span><span className="session-copy"><strong>{session.title}</strong><small>{session.message_count || 0} messages {session.latest_score !== undefined && session.latest_score !== null ? `· ${Math.round(session.latest_score * 100)} score` : ""}</small></span></button>)}{!sessions.length && <p className="no-sessions">Your conversations will appear here.</p>}</div></div>
      <div className="sidebar-bottom"><div className="local-status"><span className="live-dot" /><div><strong>Tier 1 engine online</strong><small>Private · SQLite connected</small></div></div><button className="profile-button" onClick={() => navigate("settings")}><span className="profile-avatar">{user.name.slice(0, 1).toUpperCase()}</span><span><strong>{user.name}</strong><small>{user.email}</small></span><Settings size={15} /></button></div>
    </aside>
    <main className="main-shell">
      <header className="topbar"><div className="topbar-title"><button className="icon-button menu-button" onClick={() => setSidebarOpen(true)} aria-label="Open navigation"><Menu size={19} /></button><span>{viewMeta[view].eyebrow}</span><ChevronRight size={13} /><strong>{viewMeta[view].label}</strong></div><div className="topbar-actions">{view === "chat" && latestScore !== undefined && latestScore !== null && <span className="topbar-score"><Activity size={14} />LATEST {Math.round(latestScore * 100)}/100</span>}<span className="topbar-local"><span className="live-dot" />LOCAL</span><button className="icon-button" onClick={onTheme} aria-label={`Switch to ${theme === "dark" ? "light" : "dark"} theme`}>{theme === "dark" ? <Sun size={17} /> : <Moon size={17} />}</button><button className="icon-button logout-icon" onClick={logout} aria-label="Sign out"><LogOut size={17} /></button></div></header>
      <div className="view-container">
        {view === "chat" && <ChatView session={activeSession} sessions={sessions} messages={messages} loading={loadingChat} sending={sending} selectedEvaluation={selectedEvaluation} onSelectEvaluation={setSelectedEvaluation} onOpenEvaluation={setDetailEvaluation} onSend={sendMessage} onNew={() => setNewOpen(true)} onDelete={() => setDeleteOpen(true)} onSaveContext={saveContext} onToggleWebSearch={updateWebSearch} documents={documents} uploadingFile={uploadingFile} onUpload={uploadDocument} onRemoveDocument={removeDocument} />}
        {view === "dashboard" && <DashboardView data={dashboard} loading={dashboardLoading} onInspect={setDetailEvaluation} />}
        {view === "evaluations" && <EvaluationsView evaluations={evaluations} loading={evaluationsLoading} onInspect={setDetailEvaluation} />}
        {view === "benchmarks" && <BenchmarkRegistryView />}
        {view === "settings" && <SettingsView data={settings} user={user} onSaved={setSettings} onLogout={logout} />}
      </div>
    </main>
    {newOpen && <Modal title="New evaluated conversation" eyebrow="CHAT SETUP" onClose={() => setNewOpen(false)}><form className="new-chat-form" onSubmit={createSession}><label className="field-label">CONVERSATION TITLE<div className="input-shell"><input value={newTitle} onChange={(e) => setNewTitle(e.target.value)} placeholder="e.g. Ration card support" maxLength={120} autoFocus /></div></label><label className="field-label">SOURCE CONTEXT <span className="optional">OPTIONAL</span><textarea value={newContext} onChange={(e) => setNewContext(e.target.value)} placeholder="Paste trusted evidence for grounded answers and faithfulness checks…" maxLength={20000} /></label><p className="form-hint">You can add or edit source context later. Local mode works with or without an AI key.</p><div className="modal-actions"><button type="button" className="secondary-button" onClick={() => setNewOpen(false)}>Cancel</button><button type="submit" className="primary-button" disabled={creating}><Plus size={16} />{creating ? "Creating…" : "Create conversation"}</button></div></form></Modal>}
    {deleteOpen && <Modal title="Delete this conversation?" eyebrow="CONFIRM ACTION" onClose={() => setDeleteOpen(false)}><p className="confirm-copy">This permanently removes <strong>{activeSession?.title}</strong>, its messages, and their evaluations from your local database.</p><div className="modal-actions"><button className="secondary-button" onClick={() => setDeleteOpen(false)}>Keep conversation</button><button className="danger-button" onClick={deleteSession}><Trash2 size={16} />Delete permanently</button></div></Modal>}
    {detailEvaluation && <Modal title={detailEvaluation.session_title || "Response evaluation"} eyebrow={`EVIDENCE RECORD · TIER ${detailEvaluation.tier}`} onClose={() => setDetailEvaluation(null)} wide><EvaluationDetails evaluation={detailEvaluation} /></Modal>}
  </div>;
}
