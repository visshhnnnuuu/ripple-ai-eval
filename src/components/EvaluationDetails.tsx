import { AlertTriangle, CheckCircle2, Clock3, Languages, ScanSearch } from "lucide-react";
import type { Evaluation } from "../types";

export function ScoreBadge({ score, label = true }: { score?: number | null; label?: boolean }) {
  if (score === undefined || score === null) return <span className="score-badge score-badge--empty">NOT SCORED</span>;
  const level = score >= 0.85 ? "good" : score >= 0.7 ? "warn" : "bad";
  return <span className={`score-badge score-badge--${level}`}><i />{Math.round(score * 100)}{label && <small>/100</small>}</span>;
}

export default function EvaluationDetails({ evaluation, compact = false }: { evaluation: Evaluation; compact?: boolean }) {
  const metrics = [
    ["Faithfulness", evaluation.faithfulness],
    ["Relevance", evaluation.relevance],
    ["Safety", evaluation.safety],
    ["Confidence", evaluation.confidence],
  ] as const;
  return <div className={`evaluation-details ${compact ? "evaluation-details--compact" : ""}`}>
    <div className="evaluation-hero">
      <div className={`score-ring ${evaluation.overall < 0.7 ? "score-ring--bad" : evaluation.overall < 0.85 ? "score-ring--warn" : ""}`} style={{ "--score": `${evaluation.overall * 360}deg` } as React.CSSProperties}><div><strong>{Math.round(evaluation.overall * 100)}</strong><span>TRUST SCORE</span></div></div>
      <div className="evaluation-verdict"><span className={`tier-label ${evaluation.tier === 2 ? "tier-label--two" : ""}`}>TIER {evaluation.tier} · {evaluation.tier === 1 ? "LOCAL FILTER" : "LLM JUDGE"}</span><h3>{evaluation.overall >= 0.85 ? "Response looks reliable" : evaluation.overall >= 0.7 ? "Review recommended" : "Response flagged"}</h3><p>{evaluation.overall >= 0.85 ? "No critical quality signals detected." : "Inspect the evidence before relying on this answer."}</p></div>
    </div>
    <div className="evaluation-metrics">{metrics.map(([name, value]) => <div key={name}><span>{name}<b>{Math.round(value * 100)}</b></span><div className="metric-track"><i style={{ width: `${value * 100}%` }} /></div></div>)}</div>
    <div className="evaluation-meta"><span><Languages size={14} />{evaluation.language}</span><span><Clock3 size={14} />{evaluation.latency_ms} ms</span><span><ScanSearch size={14} />{evaluation.flags.length} flags</span></div>
    <section className="explanation-block"><span className="section-kicker">WHY THIS SCORE</span><p>{evaluation.explanation}</p></section>
    {evaluation.mismatch && <section className="mismatch-block"><AlertTriangle size={17} /><div><strong>Exact mismatch</strong><p>{evaluation.mismatch}</p></div></section>}
    {evaluation.flags.length > 0 && <div className="flag-list">{evaluation.flags.map((flag) => <span key={flag}>{flag}</span>)}</div>}
    {!compact && evaluation.question && <section className="evidence-block"><span className="section-kicker">USER QUESTION</span><p>{evaluation.question}</p></section>}
    {!compact && evaluation.answer && <section className="evidence-block"><span className="section-kicker">AI RESPONSE</span><p>{evaluation.answer}</p></section>}
    {!compact && evaluation.context && <section className="evidence-block evidence-block--source"><span className="section-kicker">SOURCE CONTEXT</span><p>{evaluation.context}</p></section>}
    {!evaluation.flags.length && <div className="clear-note"><CheckCircle2 size={15} />All local safety and consistency checks passed.</div>}
  </div>;
}
