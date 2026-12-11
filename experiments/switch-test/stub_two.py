"""Scripted stand-in for a model, for the switch test. NOT A MODEL. One process per "provider".

  python stub_two.py PORT NAME LOGFILE [--reasoning] [--big N] [--script JSON_LIST_OF_COMMANDS]

Plays 5 bash tool calls, then a final text. A request without "tools" (a compaction summary) gets a short text.
Every request is logged as one JSON line: seq, stub name, model, message roles, and the full messages.
--reasoning: reply with a reasoning_content field before each tool call. --big N: each bash prints ~N lines.
Usage numbers are invented (prompt_tokens = request bytes / 4) so compaction thresholds can be crossed.
"""
import json, sys, threading, time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

port, name, logfile = int(sys.argv[1]), sys.argv[2], sys.argv[3]
reasoning, big = "--reasoning" in sys.argv, int(sys.argv[sys.argv.index("--big") + 1]) if "--big" in sys.argv else 0
script = json.loads(sys.argv[sys.argv.index("--script") + 1]) if "--script" in sys.argv else None  # list of bash commands, one per step
lock, count = threading.Lock(), [0]


class Handler(BaseHTTPRequestHandler):
    def log_message(self, *a): pass

    def do_POST(self):
        raw = self.rfile.read(int(self.headers["Content-Length"]))
        body = json.loads(raw)
        step = sum(m["role"] == "tool" for m in body["messages"])
        summary = "tools" not in body
        with lock:
            count[0] += 1
            with open(logfile, "a") as f:
                f.write(json.dumps({"seq": count[0], "stub": name, "t": time.time(), "path": self.path, "model": body.get("model"),
                    "tool_msgs": step, "summarisation": summary, "roles": [m["role"] for m in body["messages"]],
                    "messages": body["messages"]}) + "\n")
        if summary:
            delta, finish = {"role": "assistant", "content": f"STUB SUMMARY from {name}: earlier steps ran echo/seq commands."}, "stop"
        elif step < (len(script) if script else 5):
            cmd = script[step] if script else f"echo step{step} served-by-{name}" if not big else f"seq 1 {big}"
            delta = {"role": "assistant", "tool_calls": [{"index": 0, "id": f"call_{name}_{step}", "type": "function",
                     "function": {"name": "bash", "arguments": json.dumps({"command": cmd})}}]}
            if reasoning:
                delta["reasoning_content"] = f"{name} thinking about step {step}"
            finish = "tool_calls"
        else:
            delta, finish = {"role": "assistant", "content": f"Done ({name})."}, "stop"
        base = {"id": f"stub-{name}", "object": "chat.completion.chunk", "created": 0, "model": body["model"]}
        chunks = [{**base, "choices": [{"index": 0, "delta": delta, "finish_reason": None}]},
                  {**base, "choices": [{"index": 0, "delta": {}, "finish_reason": finish}]},
                  {**base, "choices": [], "usage": {"prompt_tokens": len(raw) // 4, "completion_tokens": 10, "total_tokens": len(raw) // 4 + 10}}]
        self.send_response(200)
        self.send_header("Content-Type", "text/event-stream")
        self.end_headers()
        for c in chunks:
            self.wfile.write(f"data: {json.dumps(c)}\n\n".encode())
        self.wfile.write(b"data: [DONE]\n\n")


ThreadingHTTPServer(("0.0.0.0", port), Handler).serve_forever()
