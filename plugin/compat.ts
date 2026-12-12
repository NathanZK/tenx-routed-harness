// Provider compatibility shim. Pi drops thought signatures from other models' tool calls, and Gemini 400s on an unsigned functionCall;
// Google's documented placeholder skips that validation. Touches nothing else in the payload.
export const SIG_PLACEHOLDER = "skip_thought_signature_validator";

/** Google generative-ai payloads only (`contents`). Returns a copy with the placeholder added, or undefined when nothing needed adding. */
export function addSigPlaceholders(payload: any): { payload: any; count: number } | undefined {
  if (!Array.isArray(payload?.contents)) return undefined;
  let count = 0;
  const contents = payload.contents.map((c: any) => !Array.isArray(c?.parts) ? c : {
    ...c, parts: c.parts.map((p: any) => p?.functionCall && !p.thoughtSignature ? (count++, { ...p, thoughtSignature: SIG_PLACEHOLDER }) : p),
  });
  return count ? { payload: { ...payload, contents }, count } : undefined;
}
