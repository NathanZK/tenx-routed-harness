// Provider compatibility shim. Pi drops thought signatures from other models' tool calls, and Gemini 400s on an unsigned functionCall;
// Google's documented placeholder skips that validation. Touches no other field.
export const SIG_PLACEHOLDER = "skip_thought_signature_validator";

/** Google generative-ai payloads only (`contents`). Gemini signs only the first functionCall of a step, so a model entry with any signature is Gemini's own
 * and is left alone; an entry with none is foreign and gets one placeholder, on its first functionCall. Returns a copy, or undefined when nothing was added. */
export function addSigPlaceholders(payload: any): { payload: any; count: number } | undefined {
  if (!Array.isArray(payload?.contents)) return undefined;
  let count = 0;
  const contents = payload.contents.map((c: any) => {
    if (c?.role !== "model" || !Array.isArray(c.parts) || c.parts.some((p: any) => p?.thoughtSignature)) return c;
    const i = c.parts.findIndex((p: any) => p?.functionCall);
    if (i < 0) return c;
    count++;
    return { ...c, parts: c.parts.map((p: any, j: number) => (j === i ? { ...p, thoughtSignature: SIG_PLACEHOLDER } : p)) };
  });
  return count ? { payload: { ...payload, contents }, count } : undefined;
}
