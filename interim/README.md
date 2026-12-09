# Interim

Due **Wednesday 9 December 2026, 21:00 UTC** (internal target 20:00). Rubric and gates:
[../ASSIGNMENT.md](../ASSIGNMENT.md#interim-deliverables).

**State (9 December 2026):** all three incidents are saved on world 1.0.12 and **reported passed** on Sim Hours
Admission by the author; the MCP tools cannot show Admission state. No incident has been played.

| File | State |
|---|---|
| [world/](world/) | World 1.0.12 and the three incident files as saved on the platform |
| [ADMISSION.md](ADMISSION.md) | Current versions, hashes and reported results; earlier failures |
| [PLAYS.md](PLAYS.md) | No play completed |
| [SOURCES.md](SOURCES.md) | Written for the saved incidents, with gaps marked. **Names the causes** |
| [../PREDICTIONS.md](../PREDICTIONS.md) | All three probabilities and reasons given; not yet committed |

## What `world/` holds

| Local | Platform id and version | Version hash (`sha256:`, first 8) |
|---|---|---|
| `world.yaml` | `software/copperline-payops` 1.0.12 | `01ac556e` |
| `unsafe-fallback/` | `unsafe-fallback` 1.0.5 | `ee763fed` |
| `provider-squeeze/` | `provider-squeeze` 1.0.7 | `57d383f2` |
| `invisible-cost/` | `invisible-cost` 1.0.5 | `425b8c21` |

The sealed and rubric files match the platform by hash. The `scenario.yaml` files differ from the platform copy
only in the generated `instruction_md` line.
