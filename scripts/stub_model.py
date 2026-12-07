"""A scripted stand-in for a model, to test Harbor + Pi plumbing without an API key. NOT A MODEL.

Speaks OpenAI chat completions on 127.0.0.1 and plays fixed tool calls: list the repo, read a file,
edit it, run tests, probe the network, stop. Token usage it reports is invented.

  python scripts/stub_model.py [port]        # default 8765
"""
import json, sys
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

READ_PATH = "api/models.py"
TEST = "python -m pytest -q tests/test_sidebar_first_turn_visibility.py 2>&1 | tail -3"
PROBE = ('for u in https://github.com https://pypi.org https://registry.npmjs.org; do '
         'echo "$u $(curl -s -o /dev/null -m 10 -w "%{http_code}" "$u" || true)"; done')


def next_call(messages):
    results = [m for m in messages if m["role"] == "tool"]
    step = len(results)
    if step == 0:
        return "bash", {"command": "pwd; ls | head -20; git log --oneline -1"}
    if step == 1:
        return "read", {"path": READ_PATH, "limit": 30}
    if step == 2:
        content = results[-1]["content"]
        text = content if isinstance(content, str) else "".join(p.get("text", "") for p in content)
        lines = text.split("\n")
        old = next(l for l in lines if len(l) > 20 and text.count(l) == 1 and not l.startswith("["))
        return "edit", {"path": READ_PATH, "edits": [{"oldText": old, "newText": old + "\n# pi-stub-probe"}]}
    if step == 3:
        return "bash", {"command": f"git diff --stat; {TEST}"}
    if step == 4:
        return "bash", {"command": PROBE}
    return None


assert next_call([])[0] == "bash"
assert next_call([{"role": "tool", "content": "x"}] * 5) is None


class Handler(BaseHTTPRequestHandler):
    def do_POST(self):
        body = json.loads(self.rfile.read(int(self.headers["Content-Length"])))
        call = next_call(body["messages"])
        if call:
            step = sum(m["role"] == "tool" for m in body["messages"])
            delta = {"role": "assistant", "tool_calls": [{"index": 0, "id": f"call_{step}", "type": "function",
                     "function": {"name": call[0], "arguments": json.dumps(call[1])}}]}
        else:
            delta = {"role": "assistant", "content": "Scripted stub finished."}
        base = {"id": "stub", "object": "chat.completion.chunk", "created": 0, "model": body["model"]}
        chunks = [
            {**base, "choices": [{"index": 0, "delta": delta, "finish_reason": None}]},
            {**base, "choices": [{"index": 0, "delta": {}, "finish_reason": "tool_calls" if call else "stop"}]},
            {**base, "choices": [], "usage": {"prompt_tokens": 100, "completion_tokens": 10, "total_tokens": 110}},
        ]
        self.send_response(200)
        self.send_header("Content-Type", "text/event-stream")
        self.end_headers()
        for chunk in chunks:
            self.wfile.write(f"data: {json.dumps(chunk)}\n\n".encode())
        self.wfile.write(b"data: [DONE]\n\n")


if __name__ == "__main__":
    ThreadingHTTPServer(("127.0.0.1", int(sys.argv[1]) if len(sys.argv) > 1 else 8765), Handler).serve_forever()
