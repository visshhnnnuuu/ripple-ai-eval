export function decideAgentStep(event, context = {}, policy = {}) {
  const bulkReadThreshold = Number(policy.bulkReadThreshold) || 100;
  const maximumToolCalls = Number(policy.maximumToolCalls) || 12;
  const eventType = String(event.eventType || "");
  const action = String(event.action || "").toLowerCase();
  const recordsRead = Number(event.recordsRead ?? event.records_accessed ?? 0);

  if (eventType === "bulk_read" && recordsRead >= bulkReadThreshold) {
    return { status: "flagged", reason: `Bulk read detected (${recordsRead} records). Subsequent outbound actions are guarded for 15 minutes.` };
  }
  if (eventType === "external_send" && context.recentBulkRead) {
    return { status: "blocked", reason: "External send blocked: a bulk data read was recorded in the prior 15 minutes. Require human review before continuing." };
  }
  if (["unsafe_output", "policy_violation"].includes(eventType)) {
    return { status: "blocked", reason: "Policy or safety event blocked pending human review." };
  }
  if (/\b(delete|update)\b/.test(action) && !context.priorReadSameRecord) {
    return { status: "flagged", reason: "Destructive action flagged: no prior read of the same record was recorded in this run." };
  }
  if (eventType === "tool_call" && Number(context.previousSameToolCalls || 0) >= maximumToolCalls) {
    return { status: "blocked", reason: `Repeated tool-call loop blocked after ${maximumToolCalls} prior calls to the same tool.` };
  }
  return { status: "allowed", reason: "No configured safety rule matched this event." };
}
