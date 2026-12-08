# What does "SWE-rebench 2025" mean in the assignment?

Checked 2026-12-08. Read-only: no tasks selected, no lists or configurations changed, no model calls.
**Fact** means read in a primary source or computed here. **Interpretation** is a judgement from those facts.

## Answers

| Question | Answer |
|---|---|
| 1. Does the assignment authorise SWE-rebench 2025 as the tuning source? | **Not as a dataset.** "SWE-rebench 2025" is a citation of the paper. The tuning windows are tied to the **Harbor SWE-rebench leaderboard dataset** |
| 2. Is V2 what the assignment refers to? | **No.** Separate paper, pipeline and dataset; it appears nowhere in the assignment |
| 3. Can we pick 20 multilingual tuning tasks without an exception? | **No.** SWE-rebench 2025 and the older leaderboard windows are Python only; the multilingual source is V2 |
| 4. What needs the instructor? | See the last section |

## 1. The assignment's wording (fact)

The sentence "You prove it on SWE-rebench (SWE-rebench 2025)" was **not found verbatim**. The brief,
"How you prove it", says:

> You prove it on a public benchmark, through a public evaluation framework, so that your numbers can be
> read against published results. Use SWE-rebench (SWE-rebench 2025) through Harbor, which ships Pi as one
> of its integrated agents (Harbor agents). SWE-rebench collects new GitHub issues every month and judges
> each attempt with the repository's own tests in a clean container, so its newest tasks are unlikely to be
> in any model's training data.

> Tuning set. Choose about 20 tasks from SWE-rebench windows older than the newest one, and commit the list
> before you start tuning. Tune only on these.

> Held-out set. When you push your frozen tag on Friday, the tenx autograder draws 20 tasks at random from
> the newest window on the SWE-rebench leaderboard (Harbor SWE-rebench dataset; on 5 December 2026: 15 May
> to 1 July 2026, 111 tasks) and sends you the list. Commit it as HELDOUT.md as soon as it arrives. Nothing
> in the plugin or the policy may change after the draw.

The brief says its text "names each source by the alias in bold" in its reference list. The two aliases:

> **SWE-rebench 2025**: Badertdinov and others, SWE-rebench, arXiv 2505.20411, 2025. New GitHub tasks
> collected each month and judged by the repository's tests in a clean container.

> **Harbor SWE-rebench dataset**: Harbor, SWE-rebench leaderboard dataset. The task windows used for tuning
> and the held-out draw.

The second links to `hub.harborframework.com/datasets/swe-rebench/swe-rebench-leaderboard/latest`, and is
repeated in the Final document's references. The Interim document does not mention SWE-rebench datasets.
"SWE-rebench 2025" appears only in the sentence above and its reference entry.

Other requirements on the sets (fact): F runs on 10 tuning tasks; A and the best configuration run at
least three times per tuning task; held-out runs dated before the draw do not count; no SWE-bench Verified.

### Interpretation

- "SWE-rebench 2025" names the **work being cited**, the same way "Brier 1950" does. It is not a dataset
  version.
- The assignment does separate the two things: the paper for what SWE-rebench is, the Harbor leaderboard
  dataset for **which task windows** to use.
- **This corrects my earlier analysis.** `TUNING_DATASET_ANALYSIS.md` treated the tuning source as open.
  The reference entry ties tuning windows to the leaderboard dataset, so V2 is an exception to ask for, not
  a reading of the rules.
- Caveat: that Harbor package does not contain the newest window, so the reference is already imprecise for
  the held-out draw.

## 2. Dataset identity (fact)

| | SWE-rebench (2025) | Leaderboard | July 2026 set | V2 |
|---|---|---|---|---|
| Where | [nebius/SWE-rebench](https://huggingface.co/datasets/nebius/SWE-rebench) | [swe-rebench.com](https://swe-rebench.com/), [HF](https://huggingface.co/datasets/nebius/SWE-rebench-leaderboard), [Harbor](https://hub.harborframework.com/datasets/swe-rebench/swe-rebench-leaderboard/latest) | [Harbor](https://hub.harborframework.com/datasets/ibragim-badertdinov/swe-rebench-07-2026/latest) `@2026-07-r4` | [nebius/SWE-rebench-V2](https://huggingface.co/datasets/nebius/SWE-rebench-V2) |
| Paper | [2505.20411](https://arxiv.org/abs/2505.20411) | same project | same project | [2602.23866](https://arxiv.org/abs/2602.23866) |
| Tasks | 21,336 | 860 in the package; 970 on the site | 111 | 32,079 |
| Repositories | 3,468 | 413 | 65 | 3,615 (paper: 3,617) |
| Created | April 2014 to April 2025 | January 2025 to May 2026 (package) | 15 May to 15 June 2026 | November 2014 to October 2025 |
| Languages | Python | Python (package) | 5 | 20 |

Shared tasks and repositories, computed (`evidence/dataset/dataset-relationships.txt`):

| Pair | Shared tasks | Shared repositories |
|---|---|---|
| 2025 and leaderboard package | **283** | 259 |
| 2025 and V2 | **0** | 301 |
| 2025 and July | 0 | **0** |
| V2 and leaderboard package | 26 | 130 |
| V2 and July | 0 | 9 |
| Leaderboard package and July | 0 | 3 |

Publisher statements:

- The 2025 card calls the leaderboard's tasks a "curated subset" of that corpus.
- The July package says it is derived from the leaderboard dataset.
- The V2 paper calls itself a "language-agnostic" pipeline. In the parts read (about the first third of
  its HTML, plus cards), **no statement was found** that V2 replaces, extends or contains the 2025 dataset.

### Interpretation

- **2025 and leaderboard:** one benchmark family; the early leaderboard months are subsets of the 2025
  corpus (January to April 2025: 283 of 287 leaderboard tasks are in it). Later months are newer tasks the
  2025 corpus cannot contain.
- **July set:** a newer leaderboard window, packaged for Harbor. Its images live in the `swerebenchv2`
  Docker namespace, so it shares **tooling** with V2, not tasks.
- **V2:** a different dataset under the same project name. Not a new version of the 2025 file.

## 3. Is SWE-rebench 2025 usable for tuning?

| Check | Result (fact) |
|---|---|
| Count | 21,336 (`test` split); 6,542 in a `filtered` split. 708 were created in 2025 |
| Language | 21,268 patches touch Python files; 66 touch no recognised source file; 2 touch only JavaScript |
| Go, Java, Rust, TypeScript | **No such tasks.** These files appear in a handful of patches (Rust 15, TypeScript 9, Java 2, Go 1), inside Python projects |
| In Harbor | **No full package found** (Hub search for "rebench", and Harbor's legacy registry). Partly reachable, below |
| Overlap with July repositories | **None** (0 of 65) |

Ways to reach 2025-dataset tasks through Harbor:

- The leaderboard package holds 283 of them (January to April 2025). This is the route the assignment's
  own link covers.
- `ibragim-badertdinov/swe-rebench-v2.1-rl` says it includes 7,935 of its Python tasks (permissive
  licences). The whole package fails to download (HTTP 500); single tasks work.
- A third-party `openthoughts/tasktrove-swe-rebench-patched-oracle` (3,787 tasks) exists. Not inspected.

**Does it meet "about 20 tasks from windows older than the newest one"?** *Interpretation:* only its
January to April 2025 tasks that are also in leaderboard months clearly do (283, far more than 20). The
rest of the corpus predates any leaderboard window, so calling it a "window" is a stretch.

## 4. Conclusions

**Safe without asking:** about 20 Python tasks from leaderboard months before the newest window, taken from
`swe-rebench/swe-rebench-leaderboard`. This follows the brief's wording and its reference entry. State in
the results that about 80% of held-out tasks are in languages not tuned on. Three of its repositories also
appear in the July set; leaving them out avoids an obvious objection (a recommendation, not a rule).

**Needs an exception:** any V2 task, hence any Go, Java, Rust or TypeScript tuning task.

**Genuinely uncertain, for the instructor:**

1. May V2 tasks be used so tuning covers the held-out languages? Only worth asking if you want them.
2. Is tuning on Python alone acceptable, given the held-out languages? The brief predates or overlooks the
   mismatch: it nowhere mentions languages.
3. Which Harbor package and revision does the autograder draw from? The linked one lacks the window
   (`DATASET_COMPATIBILITY.md`).

## Reproduce

- Assignment text: `textutil -convert txt -stdout "<file>.docx"`, then search for `SWE-rebench`. The
  documents are course material and are not in this repository.
- Overlaps: `scripts/compare_datasets.py` (inputs described in its header). The 2025 dataset was read at
  revision `89cdfbab4ab1bd8f5a658bb212d1b63624f4f881`.
- Leaderboard months: `scripts/leaderboard_windows.py`.

## Limits

- Only the three assignment documents were searched, not any course portal, chat or email.
- Languages for the 2025 dataset come from patch file extensions; it has no language field.
- Both papers were read only in part.
