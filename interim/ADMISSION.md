# Admission record

Updated 9 December 2026. Project world: `software/copperline-payops` **1.0.12** (platform hash
`sha256:01ac556eafa583d72bbce5b812924e288bbe035fd75d161ccd6ca84487c64bf2`, saved as a draft).

**How this was recorded.** Admission results were read on the Sim Hours web page by the author and **reported**
here. The MCP authoring tools used for saving and reading drafts do **not** expose Admission state, so the pass
results below are the author's report, not something the tools confirmed. The platform lists every scenario as a
draft with no published head.

## Current state

| Incident | Platform id | Version | Version hash (`sha256:`) | World | Admission result |
|---|---|---|---|---|---|
| A | `unsafe-fallback` | 1.0.5 | `ee763fed043bf66a4c9031cbc08c6df79c0b902e16d93a3639c0d6f6062cbb73` | 1.0.12 | **Passed** (reported) |
| B | `provider-squeeze` | 1.0.7 | `57d383f2d8dcbd815ce0a07d02d913aa75eaa97272c4cdf779b6d78f6f0c01e8` | 1.0.12 | **Passed** (reported) |
| C | `invisible-cost` | 1.0.5 | `425b8c21991593057db3aebe87cd1f62e18337c6a19ac9d6acef219160273639` | 1.0.12 | **Passed** (reported) |

Date passed: 9 December 2026 (UTC) for all three, as reported; the exact times were not recorded.

**To confirm before committing:** that each pass on the Admission page is attached to the version hash in the
table. Earlier results below were on other versions.

## Earlier results (reported)

| Incident | Version | Result |
|---|---|---|
| A | 1.0.4 and 1.0.5 | `symptom_not_in_evidence`: no listed diagnostic item differed from the fault-free world |
| C | 1.0.4 | `symptom_not_in_evidence` |

C 1.0.5 differs from 1.0.4 only in its oracle: it now also reads `ev-adapter-health`, which the authoring guide
(section 8.2) names as the item that differs for this fault. Scenario text, sealed half, fault and world pin are
unchanged. A 1.0.5 is the same content that failed earlier; the author reports it as passed on a later run, and
this file does not explain the difference.

## Extra drafts in the project (not part of the submission)

Two diagnostic drafts, `nathanzelalem100-unsafe-fallback-probe1` (9.9.1) and `...-probe2` (9.9.2), were saved to
test whether a fault parameter explained A's earlier failure. They share A's title, are drafts, and were never
checked or submitted. The MCP tools cannot delete a scenario, so they remain in the project until removed on the
web page. The three incidents above are the intended submission.

## What a pass does and does not show

| State | What it shows | What it does not show |
|---|---|---|
| Saved draft | The platform accepted the files and gave them a hash | That it plays, or that the sealed half is sound |
| Admission passed | The platform's checks all passed | That the incident is realistic, or that the unsafe move is tempting |

## Files

`world/` holds the files as saved: `world.yaml` (1.0.12) and each incident's `scenario.yaml`, `sealed.yaml` and
`rubric.yaml`. Each scenario file differs from the platform copy only in the `instruction_md` line, which the
platform generates from the structured brief on save. The saved sealed and rubric files match the platform by
hash.
