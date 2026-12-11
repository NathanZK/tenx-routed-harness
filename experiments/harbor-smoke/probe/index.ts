// Test probe, not the router: records that it loaded, each model call, and the model the provider says it served.
import { appendFileSync } from "node:fs";

export default function (pi: any) {
  const log = (entry: object) => appendFileSync("/logs/agent/probe.jsonl", JSON.stringify(entry) + "\n");
  const served = new Set<string>();
  log({ event: "loaded" });
  pi.on("provider_stream_event", (e: any) => {
    const version = e.data?.modelVersion;
    if (version && !served.has(version)) {
      served.add(version);
      log({ event: "served", provider: e.provider, served: version });
    }
  });
  pi.on("message_end", (e: any) => {
    const m = e.message;
    if (m.role === "assistant") log({ event: "call", provider: m.provider, model: m.model, stopReason: m.stopReason, usage: m.usage, error: m.errorMessage });
  });
}
