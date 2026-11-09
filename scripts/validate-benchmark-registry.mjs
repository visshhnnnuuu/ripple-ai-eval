import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const registryPath = path.join(root, "datasets", "benchmark-registry.json");
const requiredIds = ["halueval", "truthfulqa", "ragtruth", "ragas-golden", "indicqa", "msmarco-xi", "in22-conv", "in22-gen"];

export function validateBenchmarkRegistry() {
  const errors = [];
  let registry;
  try {
    registry = JSON.parse(fs.readFileSync(registryPath, "utf8"));
  } catch (error) {
    return { errors: [`Cannot read benchmark registry: ${error.message}`], count: 0, download_enabled: 0 };
  }
  const entries = Array.isArray(registry.datasets) ? registry.datasets : [];
  const ids = entries.map((entry) => entry.id);
  for (const id of requiredIds) if (!ids.includes(id)) errors.push(`Missing required dataset id: ${id}`);
  if (ids.length !== requiredIds.length) errors.push(`Expected ${requiredIds.length} dataset entries; found ${ids.length}.`);
  if (new Set(ids).size !== ids.length) errors.push("Dataset registry ids must be unique.");

  for (const entry of entries) {
    if (!entry.name || !entry.dataset_id || !entry.category) errors.push(`${entry.id || "unknown"}: name, dataset_id, and category are required.`);
    if (!/^https:\/\//.test(entry.source_url || "")) errors.push(`${entry.id}: source_url must use HTTPS.`);
    if (!entry.license || !entry.license.status || !entry.license.notes) errors.push(`${entry.id}: explicit license status and notes are required.`);
    if (!entry.access || !entry.status) errors.push(`${entry.id}: access and status must be explicit.`);
    if (!Array.isArray(entry.fields) || !Array.isArray(entry.sources) || entry.sources.length === 0) errors.push(`${entry.id}: verified field notes and source URLs are required.`);
    if (entry.revision !== null && !/^[a-f0-9]{40}$/i.test(entry.revision || "")) errors.push(`${entry.id}: revision must be a full 40-character commit SHA or null.`);
    if (!entry.download || typeof entry.download.supported !== "boolean") errors.push(`${entry.id}: an explicit download decision is required.`);
    if (entry.download?.supported) errors.push(`${entry.id}: automatic downloads must remain disabled until a manual rights/schema gate is cleared.`);
    for (const source of entry.sources || []) {
      if (!/^https:\/\//.test(source.url || "")) errors.push(`${entry.id}: source ${source.title || "(untitled)"} must use HTTPS.`);
    }
    if (entry.research_file && !fs.existsSync(path.join(root, entry.research_file))) errors.push(`${entry.id}: missing research file ${entry.research_file}.`);
  }
  return { errors, count: entries.length, download_enabled: entries.filter((entry) => entry.download?.supported).length };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const result = validateBenchmarkRegistry();
  if (result.errors.length) {
    console.error(result.errors.join("\n"));
    process.exitCode = 1;
  } else {
    console.log(`Benchmark registry valid: ${result.count} required datasets; ${result.download_enabled} automatic downloads enabled.`);
  }
}
