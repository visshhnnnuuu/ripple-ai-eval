import { AlertTriangle, CheckCircle2, Clock3, Languages, ScanSearch } from "lucide-react";
import type { Evaluation, SourceReference } from "../types";

export function ScoreBadge({ score, label = true }: { score?: number | null; label?: boolean }) {
  if (score === undefined || score === null) return <span className="score-badge score-badge--empty">NOT SCORED</span>;
  const level = score >= 0.85 ? "good" : score >= 0.7 ? "warn" : "bad";
  return <span className={`score-badge score-badge--${level}`}><i />{Math.round(score * 100)}{label && <small>/100</small>}</span>;
}

function tokenUsage(prompt: number | null | undefined, completion: number | null | undefined) {
  if (prompt === null || prompt === undefined) {
    if (completion === null || completion === undefined) return "Provider usage not reported";
    return `Prompt — · completion ${completion.toLocaleString()}`;
  }
  return `Prompt ${prompt.toLocaleString()} · completion ${completion === null || completion === undefined ? "—" : completion.toLocaleString()}`;
}

function costText(value: number | null | undefined, provider: string | null | undefined) {
  if (value !== null && value !== undefined) return `$${value.toFixed(6)}`;
  return provider ? "Unpriced / unknown" : "Not recorded";
}

function responseIdentity(evaluation: Evaluation) {
  const actual = evaluation.response_model_name || evaluation.response_provider;
  const attempted = evaluation.response_attempted_model_name || evaluation.response_attempted_provider;
  if (evaluation.response_provider === "local-fallback" && attempted) return `Local fallback · attempted ${attempted}`;
  return actual || (attempted ? `Attempted ${attempted}; response model unreported` : "Not recorded");
}

function sourceReferences(evaluation: Evaluation): SourceReference[] {
  if (evaluation.source_document_links?.length) return evaluation.source_document_links;
  return evaluation.source_documents || [];
}

export default function EvaluationDetails({ evaluation, compact = false }: { evaluation: Evaluation; compact?: boolean }) {
  const metrics: Array<[string, number | null | undefined]> = [
    ["Faithfulness", evaluation.faithfulness],
    ["Relevance", evaluation.relevance],
    ["Safety", evaluation.safety],
    ["Confidence", evaluation.confidence],
  ];
  const sources = sourceReferences(evaluation);
  const responseProvider = evaluation.response_provider || evaluation.response_attempted_provider;
  return <div className={`evaluation-details ${compact ? "evaluation-details--compact" : ""}`}>
    <div className="evaluation-hero">
      <div className={`score-ring ${evaluation.overall < 0.7 ? "score-ring--bad" : evaluation.overall < 0.85 ? "score-ring--warn" : ""}`} style={{ "--score": `${evaluation.overall * 360}deg` } as React.CSSProperties}><div><strong>{Math.round(evaluation.overall * 100)}</strong><span>TRUST SCORE</span></div></div>
      <div className="evaluation-verdict"><span className={`tier-label ${evaluation.tier === 2 ? "tier-label--two" : ""}`}>TIER {evaluation.tier} · {evaluation.tier === 1 ? "LOCAL FILTER" : "LLM JUDGE"}</span><h3>{evaluation.overall >= 0.85 ? "Response looks reliable" : evaluation.overall >= 0.7 ? "Review recommended" : "Response flagged"}</h3><p>{evaluation.overall >= 0.85 ? "No critical quality signals detected." : "Inspect the evidence before relying on this answer."}</p></div>
    </div>
    <div className="evaluation-metrics">{metrics.map(([name, value]) => <div key={name}><span>{name}<b>{value === null || value === undefined ? "Not measured" : Math.round(value * 100)}</b></span><div className="metric-track"><i style={{ width: value === null || value === undefined ? "0%" : `${value * 100}%` }} /></div></div>)}</div>
    <div className="evaluation-meta"><span><Languages size={14} />{evaluation.language}</span><span><Clock3 size={14} />Tier 1 evaluation {evaluation.evaluation_latency_ms === null || evaluation.evaluation_latency_ms === undefined ? "time not recorded" : `${evaluation.evaluation_latency_ms.toLocaleString()} ms`}</span><span><ScanSearch size={14} />{evaluation.flags.length} flags</span></div>

    <section className="evaluation-telemetry" aria-label="Model telemetry">
      <article><span>Response generator</span><strong title={responseIdentity(evaluation)}>{responseIdentity(evaluation)}</strong></article>
      <article><span>Provider-reported tokens</span><strong>{tokenUsage(evaluation.response_prompt_tokens, evaluation.response_completion_tokens)}</strong></article>
      <article><span>Measured response latency</span><strong>{evaluation.response_latency_ms === null || evaluation.response_latency_ms === undefined ? "Not recorded" : `${evaluation.response_latency_ms.toLocaleString()} ms`}</strong></article>
      <article><span>Response cost estimate</span><strong>{costText(evaluation.response_cost_estimate, responseProvider)}</strong><small>Rate-based estimate only; not an invoice.</small></article>
      {evaluation.judge_attempted && <>
        <article><span>Tier 2 judge</span><strong>{evaluation.judge_model_name || evaluation.judge_provider || "Model unreported"}</strong></article>
        <article><span>Judge-reported tokens</span><strong>{tokenUsage(evaluation.judge_prompt_tokens, evaluation.judge_completion_tokens)}</strong></article>
        <article><span>Judge latency</span><strong>{evaluation.judge_latency_ms === null || evaluation.judge_latency_ms === undefined ? "Not recorded" : `${evaluation.judge_latency_ms.toLocaleString()} ms`}</strong></article>
        <article><span>Judge cost estimate</span><strong>{costText(evaluation.eval_cost_estimate, evaluation.judge_provider || evaluation.judge_model_name)}</strong><small>Unknown spend is not displayed as zero.</small></article>
      </>}
    </section>

    <section className="explanation-block"><span className="section-kicker">WHY THIS SCORE</span><p>{evaluation.explanation}</p></section>
    {evaluation.mismatch && <section className="mismatch-block"><AlertTriangle size={17} /><div><strong>Exact mismatch</strong><p>{evaluation.mismatch}</p></div></section>}
    {evaluation.flags.length > 0 && <div className="flag-list">{evaluation.flags.map((flag) => <span key={flag}>{flag}</span>)}</div>}
    {!evaluation.flags.length && <div className="clear-note"><CheckCircle2 size={15} />All local safety and consistency checks passed.</div>}
    {!compact && evaluation.question && <section className="evidence-block"><span className="section-kicker">USER QUESTION</span><p>{evaluation.question}</p></section>}
    {!compact && evaluation.answer && <section className="evidence-block"><span className="section-kicker">AI RESPONSE</span><p>{evaluation.answer}</p></section>}
    {!compact && evaluation.context && <section className="evidence-block evidence-block--source"><span className="section-kicker">SOURCE CONTEXT</span><p>{evaluation.context}</p></section>}
    {sources.length > 0 && <section className="evidence-block"><span className="section-kicker">PRIVATE SOURCE FILES</span><ul className="evaluation-source-list">{sources.map((source) => <li key={source.id}>{source.url ? <a href={source.url} target="_blank" rel="noreferrer">{source.filename}</a> : <span>{source.filename}</span>}</li>)}</ul></section>}
  </div>;
}
