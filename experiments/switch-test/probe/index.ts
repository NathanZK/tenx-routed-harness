// Switch-test probe, not the router. Logs to /logs/agent/switch.jsonl.
//   SWITCH_METHOD=a  registers virtual model router/auto; route() follows ROUTER_TEST_SCHEDULE ("A,A,B,B,A", cycled)
//   SWITCH_METHOD=b  calls pi.setModel(stubB/stub-b) from turn_end after turn 2 (run with -m stubA/stub-a)
// Always logs: load, every assistant message_end (served provider/model), model_select, compaction events.
import { appendFileSync } from "node:fs";

export default function (pi: any) {
  const log = (event: string, data: object = {}) =>
    appendFileSync("/logs/agent/switch.jsonl", JSON.stringify({ t: Date.now() / 1000, event, ...data }) + "\n");
  const method = process.env.SWITCH_METHOD || "";
  log("loaded", { method, schedule: process.env.ROUTER_TEST_SCHEDULE });

  if (method === "a") {
    const schedule = (process.env.ROUTER_TEST_SCHEDULE || "A,A,B,B,A").split(",");
    let n = 0;
    pi.registerVirtualModel({
      provider: "router", id: "auto", name: "Switch test router", contextWindow: 128000, maxTokens: 4096,
      route(request: any, ctx: any) {
        const want = schedule[Math.min(n, schedule.length - 1)];
        n++;
        const [provider, id] = want === "A" ? ["stubA", "stub-a"] : ["stubB", "stub-b"];
        log("route", { call: n, reason: request.reason, requested: `${provider}/${id}`, previous: request.previous && `${request.previous.model.provider}/${request.previous.model.id}` });
        return { model: ctx.modelRegistry.find(provider, id), thinkingLevel: request.thinkingLevel };
      },
    });
  }

  let turns = 0;
  pi.on("turn_end", async (_e: any, ctx: any) => {
    turns++;
    log("turn_end", { turn: turns, ctx_model: ctx.model && `${ctx.model.provider}/${ctx.model.id}` });
    if (method === "b" && turns === 2) {
      const ok = await pi.setModel(ctx.modelRegistry.find("stubB", "stub-b"));
      log("setModel", { after_turn: 2, ok });
    }
  });
  pi.on("message_end", (e: any) => {
    const m = e.message;
    if (m.role === "assistant") log("call_served", { provider: m.provider, model: m.model, api: m.api, stopReason: m.stopReason, usage: m.usage, error: m.errorMessage });
  });
  pi.on("model_select", (e: any) => log("model_select", { model: `${e.model?.provider}/${e.model?.id}`, source: e.source }));
  pi.on("session_before_compact", (e: any) => log("session_before_compact", { reason: e.reason }));
  pi.on("session_compact", (e: any) => log("session_compact", { reason: e.reason, willRetry: e.willRetry, fromExtension: e.fromExtension, tokensBefore: e.compactionEntry?.tokensBefore }));
  pi.on("session_compact_failed", (e: any) => log("session_compact_failed", { reason: e.reason, error: e.errorMessage }));
}
