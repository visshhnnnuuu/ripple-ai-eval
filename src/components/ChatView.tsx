import { useEffect, useRef, useState } from "react";
import type { ChangeEvent, DragEvent, FormEvent, KeyboardEvent } from "react";
import { ArrowUp, Bot, Check, ChevronDown, ExternalLink, FileText, Image, Paperclip, Pencil, Plus, ScanSearch, Search, Sparkles, Trash2, UserRound, X } from "lucide-react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import type { ChatDocument, ChatSession, Evaluation, Message } from "../types";
import EvaluationDetails, { ScoreBadge } from "./EvaluationDetails";

const suggestions = ["What is RIPPLE?", "Explain the two-tier cascade", "How does local privacy work?", "Does it support Malayalam?"];

type Props = {
  session: ChatSession | null;
  sessions: ChatSession[];
  messages: Message[];
  loading: boolean;
  sending: boolean;
  selectedEvaluation: Evaluation | null;
  onSelectEvaluation: (evaluation: Evaluation) => void;
  onOpenEvaluation: (evaluation: Evaluation) => void;
  onSend: (message: string) => Promise<void>;
  onNew: () => void;
  onDelete: () => void;
  onSaveContext: (context: string) => Promise<void>;
  onToggleWebSearch: (enabled: boolean) => Promise<void>;
  documents: ChatDocument[];
  uploadingFile: string | null;
  onUpload: (file: File) => Promise<void>;
  onRemoveDocument: (documentId: string) => Promise<void>;
};

export default function ChatView({ session, sessions, messages, loading, sending, selectedEvaluation, onSelectEvaluation, onOpenEvaluation, onSend, onNew, onDelete, onSaveContext, onToggleWebSearch, documents, uploadingFile, onUpload, onRemoveDocument }: Props) {
  const [draft, setDraft] = useState("");
  const [contextOpen, setContextOpen] = useState(false);
  const [contextDraft, setContextDraft] = useState("");
  const [savingContext, setSavingContext] = useState(false);
  const [savingWebSearch, setSavingWebSearch] = useState(false);
  const [dragActive, setDragActive] = useState(false);
  const bottomRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => { bottomRef.current?.scrollIntoView({ behavior: "smooth", block: "end" }); }, [messages, sending]);
  useEffect(() => { setContextDraft(session?.context || ""); setContextOpen(false); }, [session?.id, session?.context]);

  async function submit(event?: FormEvent) {
    event?.preventDefault();
    const message = draft.trim();
    if (!message || sending || !session) return;
    setDraft("");
    await onSend(message);
    inputRef.current?.focus();
  }

  function keyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === "Enter" && !event.shiftKey) { event.preventDefault(); submit(); }
  }

  async function saveContext() {
    setSavingContext(true);
    try { await onSaveContext(contextDraft); setContextOpen(false); } finally { setSavingContext(false); }
  }

  async function toggleWebSearch() {
    if (!session || savingWebSearch) return;
    setSavingWebSearch(true);
    try { await onToggleWebSearch(!(Number(session.web_search_enabled) === 1)); } finally { setSavingWebSearch(false); }
  }

  async function uploadFiles(files: File[]) {
    for (const file of files) await onUpload(file);
  }

  async function addFiles(event: ChangeEvent<HTMLInputElement>) {
    const files = Array.from(event.currentTarget.files || []);
    event.currentTarget.value = "";
    await uploadFiles(files);
  }

  function handleDrop(event: DragEvent<HTMLElement>) {
    if (!event.dataTransfer.files.length) return;
    event.preventDefault();
    setDragActive(false);
    void uploadFiles(Array.from(event.dataTransfer.files));
  }

  function handleDragOver(event: DragEvent<HTMLElement>) {
    if (!Array.from(event.dataTransfer.types).includes("Files")) return;
    event.preventDefault();
    setDragActive(true);
  }

  function handleDragLeave(event: DragEvent<HTMLElement>) {
    if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDragActive(false);
  }

  if (!session) {
    return <div className="chat-empty"><div className="empty-radar"><div className="brand-mark brand-mark--large"><i /><i /><i /><b /></div></div><span className="section-kicker">NO ACTIVE CONVERSATION</span><h2>Start an evaluated conversation</h2><p>Add source context when you want RIPPLE to check responses against evidence. Every answer receives a local trust score.</p><button className="primary-button" onClick={onNew}><Plus size={17} />New conversation</button>{sessions.length > 0 && <small>Or choose a conversation from the sidebar.</small>}</div>;
  }

  return <div className="chat-layout">
    <section className={`chat-column ${dragActive ? "chat-column--drop" : ""}`} onDragOver={handleDragOver} onDragLeave={handleDragLeave} onDrop={handleDrop}>
      {dragActive && <div className="drop-overlay" aria-live="polite"><FileText size={25} /><strong>Drop files to attach sources</strong><small>PDF · PPTX · DOCX · TXT · CSV · PNG · JPG · WEBP</small></div>}
      <div className="conversation-bar">
        <div><span className="section-kicker">ACTIVE EVALUATION</span><h2>{session.title}</h2></div>
        <div className="conversation-actions">
          <button type="button" className={`web-search-toggle ${Number(session.web_search_enabled) === 1 ? "enabled" : ""}`} onClick={() => void toggleWebSearch()} disabled={savingWebSearch} role="switch" aria-checked={Number(session.web_search_enabled) === 1} aria-label={`Web search ${Number(session.web_search_enabled) === 1 ? "on" : "off"}`} title="Search the web only when a question needs current information">
            <Search size={14} /><span className="web-search-label">Web search</span><strong>{savingWebSearch ? "…" : Number(session.web_search_enabled) === 1 ? "ON" : "OFF"}</strong>
          </button>
          <button className={`source-button ${session.context ? "has-context" : ""}`} onClick={() => setContextOpen(!contextOpen)}><FileText size={15} /><span>{session.context ? "Source attached" : "Add source"}</span><ChevronDown size={14} /></button>
          <button className="icon-button danger-hover" onClick={onDelete} aria-label="Delete conversation"><Trash2 size={17} /></button>
        </div>
      </div>
      {contextOpen && <div className="context-editor"><div className="context-editor-heading"><div><Pencil size={15} /><strong>Source context</strong></div><button className="icon-button" onClick={() => setContextOpen(false)} aria-label="Close source editor"><X size={16} /></button></div><p>Paste the evidence the chatbot should use. Tier 1 compares each response against this text.</p><textarea value={contextDraft} onChange={(e) => setContextDraft(e.target.value)} placeholder="Paste a policy, knowledge-base excerpt, or other trusted source…" maxLength={20000} autoFocus /><div><span>{contextDraft.length.toLocaleString()} / 20,000</span><button className="primary-button small-button" disabled={savingContext} onClick={saveContext}><Check size={15} />{savingContext ? "Saving…" : "Save source"}</button></div></div>}
      <div className="message-scroll">
        {loading ? <div className="message-loading"><span /><span /><span /><p>Loading conversation…</p></div> : messages.length === 0 ? <div className="chat-welcome"><div className="assistant-emblem"><Sparkles size={24} /></div><h3>What should we evaluate?</h3><p>Ask a question below. Your response will appear with its evaluation alongside it.</p><div className="suggestion-grid">{suggestions.map((suggestion) => <button key={suggestion} onClick={() => onSend(suggestion)} disabled={sending}>{suggestion}<ArrowUp size={14} /></button>)}</div></div> : <div className="message-list">{messages.map((message) => <article className={`message message--${message.role}`} key={message.id}>
          <div className="message-avatar">{message.role === "assistant" ? <Bot size={17} /> : <UserRound size={17} />}</div>
          <div className="message-content"><div className="message-byline"><strong>{message.role === "assistant" ? "RIPPLE Assistant" : "You"}</strong><span>{new Date(message.created_at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</span>{message.role === "assistant" && <small>{message.provider === "local" ? "LOCAL RESPONSE" : message.provider === "local-fallback" ? "LOCAL FALLBACK" : "AI PROVIDER"}</small>}</div><div className={`message-markdown ${message.role === "user" ? "message-markdown--user" : ""}`}><ReactMarkdown remarkPlugins={[remarkGfm]} components={{ a: ({ href, children }) => <a href={href} target="_blank" rel="noopener noreferrer">{children}</a> }}>{message.content}</ReactMarkdown></div>
            {message.role === "assistant" && ["empty", "unavailable"].includes(message.web_search_status || "") && <p className="web-search-disclosure" role="status">Web search could not verify current information. Treat time-sensitive details as unverified.</p>}
            {message.role === "assistant" && message.web_search_status === "disabled" && <p className="web-search-disclosure" role="status">Web search is off, so current information was not independently verified.</p>}
            {message.role === "assistant" && Boolean(message.citations?.length) && <details className="message-citations"><summary><ExternalLink size={13} />Sources ({message.citations!.length})</summary><ol>{message.citations!.map((citation) => <li key={citation.id}><a href={citation.url} target="_blank" rel="noopener noreferrer">{citation.title}</a>{citation.published_date && <small>{citation.published_date}</small>}</li>)}</ol></details>}
            {message.evaluation && <button className={`message-score ${selectedEvaluation?.id === message.evaluation.id ? "selected" : ""}`} onClick={() => onSelectEvaluation(message.evaluation!)} onDoubleClick={() => onOpenEvaluation(message.evaluation!)}><ScoreBadge score={message.evaluation.overall} /><span>Tier {message.evaluation.tier} · {message.evaluation.confidence < 0.7 ? "Uncertain" : "Confident"}</span><span className="inspect-label">Inspect</span></button>}</div>
        </article>)}
        {sending && <article className="message message--assistant"><div className="message-avatar"><Bot size={17} /></div><div className="message-content"><div className="message-byline"><strong>RIPPLE Assistant</strong><small>EVALUATING</small></div><div className="typing-dots"><i /><i /><i /></div></div></article>}
        <div ref={bottomRef} /></div>}
      </div>
      <div className="composer-wrap">
        {documents.length > 0 && <div className="attached-sources" aria-label="Sources attached to this conversation">
          <div className="attached-sources-heading"><span>SOURCE MATERIAL <b>{documents.length}/12</b></span><small>Private to this conversation</small></div>
          <div className="attached-sources-list">{documents.map((document) => <article className="source-file-card" key={document.id}>
            {document.kind === "image" && document.preview_url ? <img className="source-file-thumb" src={document.preview_url} alt={document.filename} loading="lazy" /> : <span className="source-file-icon">{document.kind === "image" ? <Image size={16} /> : <FileText size={16} />}</span>}
            <span className="source-file-name"><strong title={document.filename}>{document.filename}</strong><small>{document.kind === "image" ? "Image · visual source" : `${document.text_length.toLocaleString()} characters extracted`}</small></span>
            <button className="icon-button" type="button" aria-label={`Remove ${document.filename}`} onClick={() => void onRemoveDocument(document.id)}><X size={14} /></button>
          </article>)}</div>
        </div>}
        {uploadingFile && <div className="upload-status" role="status"><span className="spinner" /> Reading <strong>{uploadingFile}</strong>…</div>}
        <form className="composer" onSubmit={submit}>
          <input ref={fileInputRef} className="visually-hidden" type="file" multiple accept=".pdf,.pptx,.docx,.txt,.md,.csv,.png,.jpg,.jpeg,.webp" onChange={addFiles} aria-label="Choose documents or images" />
          <button className="attach-button" type="button" onClick={() => fileInputRef.current?.click()} aria-label="Attach PDF, PowerPoint, Word, text, or image files" title="Attach sources" disabled={documents.length >= 12 || Boolean(uploadingFile)}><Paperclip size={18} /></button>
          <textarea ref={inputRef} value={draft} onChange={(e) => setDraft(e.target.value)} onKeyDown={keyDown} placeholder="Ask RIPPLE anything…" rows={1} maxLength={8000} aria-label="Chat message" />
          <button className="send-button" type="submit" disabled={!draft.trim() || sending} aria-label="Send message"><ArrowUp size={20} /></button>
        </form>
        <div className="composer-note"><span><span className="live-dot" /> Tier 1 evaluates every response</span><span>PDF · PPTX · DOCX · TXT · CSV · PNG · JPG · WEBP · 12 MB max</span></div>
      </div>
    </section>
    <aside className="evaluation-inspector">
      <header><div><span className="section-kicker">LIVE ANALYSIS</span><h3>Evaluation inspector</h3></div><span className="monitor-badge"><span className="live-dot" />MONITORING</span></header>
      <div className="inspector-scroll">{selectedEvaluation ? <><EvaluationDetails evaluation={selectedEvaluation} compact /><button className="secondary-button full-width" onClick={() => onOpenEvaluation(selectedEvaluation)}>Open evidence view</button></> : <div className="inspector-empty"><ScanSearch size={28} /><h3>No response selected</h3><p>Send a message or select a score to inspect its evaluation.</p></div>}</div>
    </aside>
  </div>;
}
