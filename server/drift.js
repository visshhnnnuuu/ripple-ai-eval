const mean = (values) => values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : null;

export function summarizeDrift(baselineValues, currentValues, minimumSamples = 3) {
  const baseline = baselineValues.filter(Number.isFinite);
  const current = currentValues.filter(Number.isFinite);
  if (baseline.length < minimumSamples || current.length < minimumSamples) {
    return { status: "insufficient", baseline_score: null, current_score: null, change: null, drop_percentage: null, baseline_count: baseline.length, current_count: current.length };
  }

  const baselineScore = mean(baseline);
  const currentScore = mean(current);
  const change = currentScore - baselineScore;
  const dropPercentage = change < 0
    ? (baselineScore > 0 ? ((baselineScore - currentScore) / baselineScore) * 100 : Math.abs(change) * 100)
    : 0;
  const status = change <= -0.08 ? "alert" : change <= -0.04 ? "watch" : "steady";
  return {
    status,
    baseline_score: baselineScore,
    current_score: currentScore,
    change,
    drop_percentage: Math.round(dropPercentage * 100) / 100,
    baseline_count: baseline.length,
    current_count: current.length,
  };
}
