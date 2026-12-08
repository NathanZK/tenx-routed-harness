# Working agreements

1. One issue, one independently verifiable outcome.
2. Research ends in findings, a decision, or named unknowns.
3. Implementation includes tests and meets the issue's acceptance criteria.
4. Experiments separate hypothesis, setup, observation and interpretation (`EXPERIMENTS.md`).
5. Never report an untested capability as verified. "OpenAI-compatible" does not mean it works.
6. Never invent costs, results or held-out tasks.
7. No spending and no model API calls without the owner's explicit approval.
8. Significant design choices go in `DECISIONS.md`.
9. Reference the issue in commits and pull requests (`Refs #n`, `Closes #n`).
10. Close an issue only with evidence for its criteria (link a file, run or commit).
11. Make scope changes visible: edit the issue and say why.
12. Pi runs only in containers; keys live in `.env`, never in Git or in logs.
13. After the frozen tag, only reports, run outputs and traces change.

Labels: `priority:*`, `type:*`, `area:*`, `status:blocked` (waiting on something outside the issue),
`status:in-progress`, `parallelizable`, `decision-needed`. `priority:critical` = interim path or floor;
`high` = target; `medium` = needed but can follow; `low` = optional.
