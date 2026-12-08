# Decisions

**Accepted** = in force. **Proposed** = recommended, needs approval or evidence.

| # | Decision | Status | Alternatives | Evidence and rationale | Revisit if |
|---|---|---|---|---|---|
| D1 | Model routing inside Pi; no harness router | Accepted | route between harnesses | assignment | never |
| D2 | Pin Pi 1.8.0 and Harbor 0.28.0 | Accepted | newer releases | `ENVIRONMENT.md`; both verified together | a blocking bug |
| D3 | Pi runs only in containers | Accepted | host install | assignment rule | never |
| D4 | Held-out dataset `ibragim-badertdinov/swe-rebench-07-2026@2026-07-r4` | Proposed | the brief's linked package | linked package lacks the window; IDs match the leaderboard (`DATASET_COMPATIBILITY.md`) | instructors name another |
| D5 | Tune on Python tasks from older leaderboard windows | Proposed | SWE-rebench V2 multilingual | brief ties windows to the leaderboard (`SWE_REBENCH_2025_INTERPRETATION.md`); about 80% of held-out is not Python | instructors allow V2 |
| D6 | Route through `pi.registerVirtualModel()` | Proposed | call `setModel()` from events; gateway router | per-request hook with retry and state (`PI_INTEGRATION.md`) | the Harbor or switch test fails |
| D7 | Candidate pool: `gemini-4-hydrogen` and Cloudflare `glm-4.7-flash`, free tier | Proposed; quotas unproven | Anthropic and OpenAI (**rejected**: no free access shown); Groq, OpenRouter, NVIDIA, OpenCode (quota or price gaps) | 25× input, 18.75× output on published prices (`MODEL_PROVIDER_RESEARCH.md`) | limits too small; tool loop fails |
| D8 | Development candidates: free Nemotron via OpenRouter, and a Gemini Flash-Lite replacing 2.5 Flash | Proposed | | for plumbing only; neither is an approved pool (`PROVIDER_RESEARCH.md`) | tool calls fail |
| D12 | **Free-tier access only**; no billing, credits, subscriptions or paid fallback | Accepted (owner, 8 December) | paid access | owner's constraint; 3× rule uses published commercial prices; report actual and commercial cost separately | owner changes it |
| D9 | Reject `gemini-2.5-flash` | Accepted | use it anyway | requests are served by a different model since 1 December 2026 | never |
| D10 | Same agent-phase network allowlist for all configurations | Proposed | published public network | `NETWORK_POLICY.md` | course forbids modified tasks |
| D11 | Keep existing documents at the repository root; add folders only when they have content | Accepted | move into `docs/` | links and evidence stay valid | the root becomes unusable |
