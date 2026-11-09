import { useCallback, useEffect, useMemo, useState } from "react";
import { AlertTriangle, BookOpen, ExternalLink, FileSearch, Languages, LockKeyhole, Search, ShieldCheck } from "lucide-react";
import { api } from "../api";
import type { BenchmarkDataset, BenchmarkRegistry } from "../types";

function displayAccess(access: BenchmarkDataset["access"]) {
  return access === "public" ? "Public listing" : access === "gated" ? "Gated" : access === "restricted" ? "Restricted" : "Access unknown";
}

export default function BenchmarkRegistryView() {
  const [registry, setRegistry] = useState<BenchmarkRegistry | null>(null);
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadRegistry = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const result = await api<{ registry: BenchmarkRegistry }>("/dashboard/benchmarks");
      setRegistry(result.registry);
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : "The source registry could not be loaded.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void loadRegistry(); }, [loadRegistry]);

  const filtered = useMemo(() => {
    if (!registry) return [];
    const needle = query.trim().toLowerCase();
    if (!needle) return registry.datasets;
    return registry.datasets.filter((dataset) => [
      dataset.name, dataset.dataset_id, dataset.category || "", dataset.access, dataset.status,
      dataset.license.spdx || "", dataset.license.notes, ...dataset.languages, ...dataset.configs,
      ...dataset.splits, ...dataset.fields, ...dataset.notes,
    ].join(" ").toLowerCase().includes(needle));
  }, [query, registry]);

  if (loading) return <div className="page-loading"><span className="spinner" /><p>Loading verified benchmark sources…</p></div>;
  if (error || !registry) return <section className="benchmark-page-error"><AlertTriangle size={21} /><h1>Registry unavailable</h1><p>{error || "The benchmark source registry is not available yet."}</p><button className="secondary-button" onClick={() => void loadRegistry()}>Retry</button></section>;

  const gatedCount = registry.datasets.filter((dataset) => dataset.access === "gated").length;
  const manualCount = registry.datasets.filter((dataset) => !dataset.download.supported).length;

  return <div className="benchmark-page">
    <section className="page-heading">
      <div><span className="section-kicker">SOURCE-TRACKED EVALUATION</span><h1>Benchmark library</h1><p>Eight required datasets, with access and reuse limits kept beside the technical details.</p></div>
      <span className="system-chip"><BookOpen size={14} /> REVIEWED {registry.reviewed_at}</span>
    </section>

    <section className="benchmark-policy" aria-label="Benchmark data policy">
      <ShieldCheck size={21} />
      <div><h2>Metadata is ready. Payloads remain separate.</h2><p>{registry.policy}</p></div>
      <div className="benchmark-policy-stats"><span>{registry.datasets.length} SOURCES</span><span>{gatedCount} GATED</span><span>{manualCount} DOWNLOADS DISABLED</span></div>
    </section>

    <label className="benchmark-filter"><Search size={16} /><span className="visually-hidden">Search benchmark registry</span><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search name, language, field, or license note…" /></label>

    {filtered.length ? <div className="benchmark-grid">
      {filtered.map((dataset) => <article className="benchmark-card" key={dataset.id}>
        <header>
          <div className="benchmark-card-heading"><small>{dataset.id} · {dataset.dataset_id}</small><h2>{dataset.name}</h2></div>
          <span className="benchmark-category">{dataset.category || "Benchmark"}</span>
        </header>
        <div className="benchmark-badges">
          <span className={`benchmark-badge benchmark-badge--${dataset.access}`}><LockKeyhole size={12} />{displayAccess(dataset.access)}</span>
          <span className={`benchmark-badge benchmark-badge--${dataset.license.status}`}><ShieldCheck size={12} />{dataset.license.spdx || "License unresolved"}</span>
        </div>
        <p>{dataset.status}</p>
        {dataset.size && <p className="benchmark-size">{dataset.size}</p>}

        <div className="benchmark-metadata">
          <div className="benchmark-metadata-block"><strong><Languages size={12} /> Language coverage</strong><div className="benchmark-chip-list">{dataset.languages.length ? <>{dataset.languages.slice(0, 8).map((language) => <span className="benchmark-chip" key={language}>{language}</span>)}{dataset.languages.length > 8 && <span className="benchmark-chip">+{dataset.languages.length - 8} more</span>}</> : <span className="benchmark-chip">Not formally declared</span>}</div></div>
          <div className="benchmark-metadata-block"><strong>Configurations · splits</strong><div className="benchmark-chip-list">{[...dataset.configs.slice(0, 3).map((value) => `config: ${value}`), ...dataset.splits.slice(0, 3).map((value) => `split: ${value}`)].length ? [...dataset.configs.slice(0, 3).map((value) => `config: ${value}`), ...dataset.splits.slice(0, 3).map((value) => `split: ${value}`)].map((value) => <span className="benchmark-chip" key={value}>{value}</span>) : <span className="benchmark-chip">No formal splits recorded</span>}</div></div>
          <div className="benchmark-metadata-block"><strong><FileSearch size={12} /> Observed fields</strong><div className="benchmark-chip-list">{dataset.fields.slice(0, 6).map((field) => <span className="benchmark-chip" key={field}>{field}</span>)}{dataset.fields.length > 6 && <span className="benchmark-chip">+{dataset.fields.length - 6} more</span>}</div></div>
        </div>

        <div className="benchmark-warning"><AlertTriangle size={15} /><p><strong>Download disabled.</strong> {dataset.download.reason} {dataset.license.notes}</p></div>
        {dataset.notes.length > 0 && <p>{dataset.notes.slice(0, 2).join(" ")}</p>}
        <div className="benchmark-source-row"><a href={dataset.source_url} target="_blank" rel="noreferrer">Official source <ExternalLink size={12} /></a><code title={dataset.research_file}>{dataset.research_file}</code></div>
        {dataset.revision && <p className="benchmark-revision">Pinned revision <code>{dataset.revision}</code></p>}
      </article>)}
    </div> : <div className="benchmark-empty">No benchmark source matches that search. Try a dataset name, language code, or field name.</div>}
  </div>;
}
