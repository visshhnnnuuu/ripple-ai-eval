import { useMemo, useState } from "react";
import { Download, Search, SlidersHorizontal } from "lucide-react";
import type { Evaluation } from "../types";
import { ScoreBadge } from "./EvaluationDetails";

export default function EvaluationsView({ evaluations, loading, onInspect }: { evaluations: Evaluation[]; loading: boolean; onInspect: (evaluation: Evaluation) => void }) {
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<"all" | "flagged" | "tier2">("all");
  const filtered = useMemo(() => evaluations.filter((evaluation) => {
    const matchesQuery = `${evaluation.session_title} ${evaluation.question} ${evaluation.answer} ${evaluation.language}`.toLowerCase().includes(query.toLowerCase());
    const matchesFilter = filter === "all" || (filter === "flagged" && (evaluation.overall < 0.8 || evaluation.safety < 0.7)) || (filter === "tier2" && evaluation.tier === 2);
    return matchesQuery && matchesFilter;
  }), [evaluations, query, filter]);
  return <div className="evaluations-page">
    <section className="page-heading"><div><span className="section-kicker">EVALUATION LEDGER</span><h1>Response evidence</h1><p>Search every score, explanation, and source comparison.</p></div><a className="secondary-button download-button" href="/api/dashboard/export" download><Download size={16} />Export CSV</a></section>
    <div className="evaluation-toolbar"><label className="search-box"><Search size={17} /><input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search questions, answers, or conversations…" /></label><label className="filter-select"><SlidersHorizontal size={16} /><select value={filter} onChange={(e) => setFilter(e.target.value as typeof filter)}><option value="all">All evaluations</option><option value="flagged">Flagged only</option><option value="tier2">Tier 2 only</option></select></label><span className="result-count">{filtered.length} RESULTS</span></div>
    <section className="ledger-panel">{loading ? <div className="page-loading"><span className="spinner" /><p>Loading evaluation ledger…</p></div> : filtered.length ? <div className="evaluation-table evaluation-table--ledger"><div className="eval-table-head"><span>CONVERSATION / QUESTION</span><span>LANGUAGE</span><span>TIER</span><span>SCORE</span><span>DATE</span><span /></div>{filtered.map((evaluation) => <div className="eval-table-row" key={evaluation.id}><button className="eval-title" onClick={() => onInspect(evaluation)}><strong>{evaluation.session_title}</strong><small>{evaluation.question}</small></button><span>{evaluation.language}</span><span className="mono">TIER {evaluation.tier}</span><ScoreBadge score={evaluation.overall} label={false} /><span>{new Date(evaluation.created_at).toLocaleDateString([], { month: "short", day: "numeric", year: "numeric" })}</span><button className="text-button" onClick={() => onInspect(evaluation)}>Inspect</button></div>)}</div> : <div className="empty-table"><Search size={24} /><h3>No matching evaluations</h3><p>Try a different search or filter.</p></div>}</section>
  </div>;
}
