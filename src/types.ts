export type User = { id: string; name: string; email: string; created_at: string };
export type Evaluation = {
  id: string; message_id?: string; faithfulness: number; relevance: number; safety: number;
  overall: number; confidence: number; tier: number; language: string; explanation: string;
  mismatch: string; flags: string[]; latency_ms: number; created_at: string;
  question?: string; answer?: string; context?: string; session_title?: string; session_id?: string;
};
export type Message = {
  id: string; role: "user" | "assistant"; content: string; provider?: string;
  token_count?: number; created_at: string; evaluation: Evaluation | null;
};
export type ChatSession = {
  id: string; title: string; context: string; created_at: string; updated_at: string;
  message_count?: number; latest_score?: number;
};
export type ChatDocument = {
  id: string; session_id: string; filename: string; mime_type: string; size_bytes: number;
  text_length: number; kind: "document" | "image"; created_at: string; preview_url?: string;
};
export type AgentEvent = {
  id: string; event_type: string; action: string; target: string; status: "allowed" | "flagged" | "blocked";
  reason: string; created_at: string;
};
export type DashboardData = {
  stats: {
    total: number; average_score: number; faithfulness: number; relevance: number; safety: number;
    confidence: number; tier2: number; flagged: number; languages: number; conversations: number; avg_latency_ms: number;
    judge_calls_avoided: number; provider_configured: boolean; provider_label: string;
  };
  trends: { date: string; score: number; evaluations: number; escalations: number }[];
  languagePerformance: { language: string; evaluations: number; score: number }[];
  recent: Evaluation[];
  drift: { status: "insufficient" | "steady" | "watch" | "alert"; current_score: number | null; previous_score: number | null; change: number | null };
  agentEvents: AgentEvent[];
};
export type RuntimeSettings = {
  settings: { escalation_threshold: number; auto_escalate: number; adaptive_threshold: number; alert_threshold: number };
  runtime: { aiConfigured: boolean; model: string; providerMode: "auto" | "manus" | "openai" | "local"; database: string; tier1: string };
};
export type View = "chat" | "dashboard" | "evaluations" | "settings";
