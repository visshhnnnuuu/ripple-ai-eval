function platformCredentials() {
  const baseURL = process.env.MANUS_API_URL || process.env.BUILT_IN_FORGE_API_URL;
  const apiKey = process.env.MANUS_API_KEY || process.env.BUILT_IN_FORGE_API_KEY;
  if (!baseURL || !apiKey) return null;
  return { baseURL: baseURL.replace(/\/+$/, ""), apiKey };
}

export function hasManagedLLM() {
  return Boolean(platformCredentials());
}

async function platformRequest(path, body, timeoutMs) {
  const credentials = platformCredentials();
  if (!credentials) throw new Error("Managed Manus AI runtime credentials are not available");
  const response = await fetch(`${credentials.baseURL}${path}`, {
    method: body ? "POST" : "GET",
    headers: { Authorization: `Bearer ${credentials.apiKey}`, ...(body ? { "Content-Type": "application/json" } : {}) },
    ...(body ? { body: JSON.stringify(body) } : {}),
    signal: AbortSignal.timeout(timeoutMs),
  });
  const payload = await response.json().catch(() => null);
  const serviceError = payload?.error?.message || (typeof payload?.error === "string" ? payload.error : "");
  if (!response.ok || serviceError) throw new Error(serviceError || `Managed Manus AI returned HTTP ${response.status}`);
  if (!payload || typeof payload !== "object") throw new Error("Managed Manus AI returned an invalid response");
  return payload;
}

export async function listLLMModels() {
  const payload = await platformRequest("/v1/models", null, 20000);
  return Array.isArray(payload.data) ? payload.data : [];
}

export async function invokeLLM({ messages, model, temperature, timeoutMs = 45000 }) {
  const body = { messages };
  if (model) body.model = model;
  if (temperature !== undefined) body.temperature = temperature;
  return platformRequest("/v1/chat/completions", body, timeoutMs);
}

export async function invokeLLMStream({ messages, model, temperature, signal, timeoutMs = 90000 }) {
  const credentials = platformCredentials();
  if (!credentials) throw new Error("Managed Manus AI runtime credentials are not available");
  const body = { messages, stream: true, stream_options: { include_usage: true } };
  if (model) body.model = model;
  if (temperature !== undefined) body.temperature = temperature;
  const response = await fetch(`${credentials.baseURL}/v1/chat/completions`, {
    method: "POST",
    headers: { Authorization: `Bearer ${credentials.apiKey}`, "Content-Type": "application/json", Accept: "text/event-stream" },
    body: JSON.stringify(body),
    signal: signal || AbortSignal.timeout(timeoutMs),
  });
  if (!response.ok) {
    const detail = await response.text().catch(() => "");
    throw new Error(detail.slice(0, 500) || `Managed Manus AI returned HTTP ${response.status}`);
  }
  if (!response.body) throw new Error("Managed Manus AI did not provide a response stream");
  return response;
}
