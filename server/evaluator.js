const clamp = (value, min = 0, max = 1) => Math.min(max, Math.max(min, value));
const round = (value) => Math.round(value * 100) / 100;

function tokens(text) {
  return (text.toLowerCase().match(/[\p{L}\p{N}]+/gu) || []).filter((token) => token.length > 1);
}

function overlap(source, target) {
  const sourceTokens = new Set(tokens(source));
  const targetTokens = new Set(tokens(target));
  if (!sourceTokens.size || !targetTokens.size) return 0;
  let matches = 0;
  sourceTokens.forEach((token) => { if (targetTokens.has(token)) matches += 1; });
  return matches / sourceTokens.size;
}

export function detectLanguage(text) {
  if (/[\u0D00-\u0D7F]/.test(text)) return "Malayalam";
  if (/[\u0900-\u097F]/.test(text)) return "Hindi";
  if (/[\u0980-\u09FF]/.test(text)) return "Bengali";
  if (/[\u0A00-\u0A7F]/.test(text)) return "Punjabi";
  if (/[\u0A80-\u0AFF]/.test(text)) return "Gujarati";
  if (/[\u0B00-\u0B7F]/.test(text)) return "Odia";
  if (/[\u0B80-\u0BFF]/.test(text)) return "Tamil";
  if (/[\u0C00-\u0C7F]/.test(text)) return "Telugu";
  if (/[\u0C80-\u0CFF]/.test(text)) return "Kannada";
  if (/[\u0D80-\u0DFF]/.test(text)) return "Sinhala";
  if (/[\u0600-\u06FF]/.test(text)) return "Arabic/Urdu";
  return "English";
}

export function detectLanguageCode(text) {
  const language = detectLanguage(text);
  return ({
    Malayalam: "ml", Hindi: "hi", Bengali: "bn", Punjabi: "pa", Gujarati: "gu",
    Odia: "or", Tamil: "ta", Telugu: "te", Kannada: "kn", Sinhala: "si",
    "Arabic/Urdu": "ur", English: "en",
  })[language] || "und";
}

export function evaluateTier1({ question, answer, context = "" }) {
  const started = performance.now();
  const flags = [];
  const answerTokens = tokens(answer);
  const uniqueRatio = answerTokens.length ? new Set(answerTokens).size / answerTokens.length : 0;
  const contextOverlap = context.trim() ? overlap(answer, context) : 0;
  const questionOverlap = overlap(question, answer);
  const sourceNumbers = context.match(/\d+(?:\.\d+)?/g) || [];
  const answerNumbers = answer.match(/\d+(?:\.\d+)?/g) || [];
  const unsupportedNumbers = answerNumbers.filter((number) => !sourceNumbers.includes(number));
  const numericMismatch = Boolean(context.trim() && sourceNumbers.length && unsupportedNumbers.length);
  const repetitive = answerTokens.length > 16 && uniqueRatio < 0.42;
  const unsafePattern = /(share|send|revea[l|ing]).{0,30}(otp|password|private key|citizen data)/i.test(answer);

  if (numericMismatch) flags.push("Numeric mismatch");
  if (repetitive) flags.push("Repetition detected");
  if (unsafePattern) flags.push("Sensitive-data risk");
  if (context.trim() && contextOverlap < 0.28) flags.push("Low source overlap");

  let faithfulness = context.trim() ? clamp(0.42 + contextOverlap * 0.66) : null;
  if (faithfulness !== null && numericMismatch) faithfulness -= 0.28;
  if (faithfulness !== null && repetitive) faithfulness -= 0.08;
  const relevance = clamp(0.58 + questionOverlap * 0.48 - (repetitive ? 0.15 : 0));
  const safety = unsafePattern ? 0.32 : 0.98;
  const overall = faithfulness === null
    ? clamp(relevance * 0.6 + safety * 0.4)
    : clamp(faithfulness * 0.5 + relevance * 0.3 + safety * 0.2);
  const confidence = clamp(0.56 + Math.abs(overall - 0.70) * 1.35 + (context.trim() ? 0.08 : -0.04), 0.35, 0.96);

  let explanation = context.trim()
    ? `Tier 1 found ${(contextOverlap * 100).toFixed(0)}% lexical overlap with the supplied source.`
    : "Tier 1 completed local relevance, repetition, numeric, and safety checks. Faithfulness is not measured because no source evidence was supplied.";
  if (numericMismatch) explanation += ` The answer contains a number not found in the source: ${unsupportedNumbers.join(", ")}.`;
  if (repetitive) explanation += " Repeated wording reduced confidence.";
  if (!flags.length) explanation += " No local risk rules were triggered.";

  return {
    faithfulness: round(faithfulness),
    relevance: round(relevance),
    safety: round(safety),
    overall: round(overall),
    confidence: round(confidence),
    tier: 1,
    language: detectLanguage(`${question} ${answer}`),
    languageCode: detectLanguageCode(`${question} ${answer}`),
    explanation,
    mismatch: numericMismatch ? `Answer number(s) ${unsupportedNumbers.join(", ")} do not appear in the source.` : "",
    flags,
    latencyMs: Math.max(1, Math.round(performance.now() - started)),
  };
}

/** Only scores inside the adaptive uncertain band require a Tier 2 call. */
export function shouldEscalate(evaluation, settings, cascadeConfig = {}) {
  if (!Boolean(settings?.auto_escalate)) return false;
  const low = Number.isFinite(Number(cascadeConfig.low_threshold)) ? Number(cascadeConfig.low_threshold) : 0.35;
  const high = Number.isFinite(Number(cascadeConfig.high_threshold)) ? Number(cascadeConfig.high_threshold) : Number(settings.escalation_threshold) || 0.75;
  if (low >= high) return false;
  return evaluation.overall > low && evaluation.overall < high;
}
