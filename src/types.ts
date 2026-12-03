export type User = { id: string; name: string; email: string; created_at: string };

export type SourceReference = { id: string; filename: string; url?: string; available?: boolean };

export type WebCitation = { id: string; number: number; title: string; url: string; snippet?: string; published_date?: string | null };

export type Evaluation = {
  id: string;
  message_id?: string;
  faithfulness: number | null;
  faithfulness_measured?: boolean;
  relevance: number;
  safety: number;
  overall: number;
  confidence: number;
  tier: number;
  tier1_score?: number | null;
  language: string;
  language_code?: string | null;
  explanation: string;
  mismatch: string;
  flags: string[];
  latency_ms?: number | null;
  evaluation_latency_ms?: number | null;
  created_at: string;
  question?: string;
  answer?: string;
  context?: string;
  session_title?: string;
  session_id?: string;
  response_provider?: string | null;
  response_attempted_provider?: string | null;
  response_attempted_model_name?: string | null;
  response_model_name?: string | null;
  response_prompt_tokens?: number | null;
  response_completion_tokens?: number | null;
  response_latency_ms?: number | null;
  response_cost_estimate?: number | null;
  eval_cost_estimate?: number | null;
  judge_attempted?: boolean;
  judge_provider?: string | null;
  judge_model_name?: string | null;
  judge_prompt_tokens?: number | null;
  judge_completion_tokens?: number | null;
  judge_latency_ms?: number | null;
  source_document_id?: string | null;
  source_document_ids?: string[];
  source_document_links?: SourceReference[];
  source_documents?: SourceReference[];
};

export type Message = {
  id: string;
  role: "user" | "assistant";
  content: string;
  provider?: string | null;
  attempted_provider?: string | null;
  attempted_model_name?: string | null;
  token_count?: number | null;
  language?: string;
  language_code?: string | null;
  prompt_tokens?: number | null;
  completion_tokens?: number | null;
  latency_ms?: number | null;
  model_name?: string | null;
  cost_estimate?: number | null;
  source_document_id?: string | null;
  source_document_ids?: string[];
  source_document_links?: SourceReference[];
  citations?: WebCitation[];
  web_search_status?: "not_needed" | "disabled" | "succeeded" | "empty" | "unavailable" | string;
  created_at: string;
  evaluation: Evaluation | null;
};

export type ChatSession = {
  id: string;
  title: string;
  context: string;
  created_at: string;
  updated_at: string;
  message_count?: number;
  latest_score?: number | null;
  web_search_enabled: boolean | number;
};

export type ChatDocument = {
  id: string;
  session_id: string;
  filename: string;
  mime_type: string;
  size_bytes: number;
  text_length: number;
  kind: "document" | "image";
  language?: string;
  language_code?: string | null;
  created_at: string;
  source_url?: string;
  preview_url?: string;
};

export type AgentEvent = {
  id: string;
  event_type: string;
  action: string;
  target: string;
  status: "allowed" | "flagged" | "blocked";
  reason: string;
  created_at: string;
};

export type DriftAlert = {
  id: string;
  metric: string;
  baseline_value: number;
  current_value: number;
  drop_percentage: number;
  window_start: string;
  flagged_response_count: number;
  notified_via: string;
  created_at: string;
  dismissed_at?: string | null;
};

export type ModelUsage = {
  label: string;
  model_name: string | null;
  provider: string | null;
  response_calls?: number;
  judge_calls?: number;
  prompt_tokens: number;
  completion_tokens: number;
  token_reported_calls: number;
  costed_calls: number;
  unpriced_calls: number;
  known_cost_estimate: number | null;
};

export type DashboardData = {
  stats: {
    total: number;
    average_score: number;
    faithfulness: number | null;
    relevance: number;
    safety: number;
    confidence: number;
    tier2: number;
    flagged: number;
    languages: number;
    conversations: number;
    avg_latency_ms: number;
    latency_reported_calls: number;
    response_calls: number;
    response_prompt_tokens: number;
    response_completion_tokens: number;
    response_token_reported_calls: number;
    judge_calls: number;
    judge_prompt_tokens: number;
    judge_completion_tokens: number;
    judge_token_reported_calls: number;
    response_cost_estimate: number | null;
    judge_cost_estimate: number | null;
    cost_estimate: number | null;
    costed_calls: number;
    unpriced_calls: number;
    cost_estimate_complete: boolean;
    judge_calls_avoided: number;
    provider_configured: boolean;
    provider_label: string;
  };
  trends: { date: string; score: number; evaluations: number; escalations: number }[];
  languagePerformance: { language: string; evaluations: number; score: number }[];
  recent: Evaluation[];
  drift: {
    status: "insufficient" | "steady" | "watch" | "alert";
    current_score: number | null;
    previous_score: number | null;
    change: number | null;
    drop_percentage?: number | null;
    current_count?: number;
    baseline_count?: number;
  };
  driftAlerts: DriftAlert[];
  agentEvents: AgentEvent[];
  modelUsage: { responseModels: ModelUsage[]; judgeModels: ModelUsage[] };
};

export type BenchmarkDataset = {
  id: string;
  name: string;
  dataset_id: string;
  category?: string;
  source_url: string;
  revision?: string | null;
  access: "public" | "gated" | "restricted" | "unknown";
  status: string;
  license: { spdx: string | null; status: "verified" | "conflicting" | "unknown" | "restricted"; notes: string };
  languages: string[];
  configs: string[];
  splits: string[];
  fields: string[];
  size?: string;
  download: { supported: boolean; reason: string };
  research_file: string;
  notes: string[];
  sources?: { title: string; url: string }[];
};

export type BenchmarkRegistry = {
  version: number;
  reviewed_at: string;
  policy: string;
  datasets: BenchmarkDataset[];
};

export type RuntimeSettings = {
  settings: { escalation_threshold: number; auto_escalate: number; adaptive_threshold: number; alert_threshold: number };
  cascade?: { low_threshold: number; high_threshold: number; agreement_rate: number; window_size: number; updated_at?: string | null };
  runtime: { aiConfigured: boolean; model: string; providerMode: "auto" | "manus" | "openai" | "local"; database: string; tier1: string; webSearchConfigured?: boolean };
};

export type View = "chat" | "dashboard" | "evaluations" | "benchmarks" | "settings";
