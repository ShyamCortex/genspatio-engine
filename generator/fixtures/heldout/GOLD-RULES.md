# Gold rules for the held-out SOPs

These rules say how the gold IR for the three held-out SOPs is written and how the result is
judged. They were fixed **before** the model was run on any of them, so the answer key cannot be
shaped by what the model said. The rules below (sections 1 to 4) are the owner's text, copied
unchanged from the owner's `GOLD-RULES.md` (commit `8cf45be`); section 5 and the table are
bookkeeping.

The three SOPs, each with a hand-written gold file (`gold_status: REVIEWED`) in `gold/`:

| SOP | Text | Gold file |
|---|---|---|
| A: 29 CFR 1910.333(b)(2) | `osha-1910-333-b2.txt` | `gold/osha-1910-333-b2.ir.json` |
| B: 29 CFR 1910.269(d)(6) to (d)(8)(i) | `osha-1910-269-d6-d8i.txt` | `gold/osha-1910-269-d6-d8i.ir.json` |
| C: 29 CFR 1910.146(d), entry-procedure items | `osha-1910-146-d-entry.txt` | `gold/osha-1910-146-d-entry.ir.json` |

## 1. Core Purpose
The gold files establish the unpolluted ground truth for standard operating procedure (SOP) extraction. They model the actions prescribed by the text itself, independent of whether the simulation engine or 3D environment can currently execute them.

## 2. The Quote-Span Rule
* **Verbatim Match**: `source_quote` must be an exact, unbroken substring from the source SOP text file.
* **Shortest Expressive Span**: Take the shortest continuous span of text that contains and describes the action.
* **Zero Modification**: Never use ellipses (`...`), never omit connecting words, and never paraphrase.
* **Verification**: Every quote must match a plain-text `Ctrl+F` search in the corresponding `.txt` fixture file with 100% fidelity.

## 3. Definition of a Step
A step is a single, concrete operational or physical action executed by a worker in the strict sequence presented by the SOP.

### What Qualifies as a Step:
* Direct physical manipulation (e.g., turning a switch, attaching a lock, placing a tag, bleeding a valve).
* Required immediate operational checks (e.g., testing voltage, visually confirming clearance).
* Explicit procedural notices (e.g., warning affected employees immediately prior to isolation).

### What is NOT a Step (Exclude from Steps):
* **Conditions & Contingencies**: Clauses beginning with *"if"*, *"when"*, *"may"*, or *"unless"* describing conditional branches.
* **Prohibitions**: Negative mandates and restrictions (e.g., clauses with *"shall not"*).
* **Definitions & Context**: Informational scope, descriptions of equipment, or background explanations.
* **Authorization / Roles**: Statements indicating who is permitted or certified to perform the task.
* **Implicit Actions**: Never extrapolate or invent actions not stated in the text (e.g., do not add PPE donning, tool fetching, or routine safety handshakes unless the SOP text explicitly commands it).

*(Note: These non-step elements belong in rules, prerequisites, or notes—never as procedure steps.)*

## 4. Pre-Registered Evaluation Pass Bar
Set prior to running model benchmarks against held-out datasets:
* **Step Recall**: $\ge 0.90$
* **Step Precision**: $\ge 0.90$
* **Quote Errors**: Exactly $0$ (zero tolerance for hallucinated or mismatched quotes)

## 5. What is fixed already

- The SOP text files are saved as fetched and are not edited.
- The golds are listed in `generator/eval/cases.ts` as `held-out`. The prompts, the scorer
  (`compareIR.ts`), the pass bar above and the verb table are not changed after a held-out result
  is seen. The report (`generator/eval/report.ts`) marks every held-out SOP, and the A to C total,
  against the bar in section 4.
- Provenance: Gold covers only the text in the saved fixture. Step selection by Shyam; quote text aligned to the fixture by Claude Code before any model run; reviewed by Shyam.
- B s10: the file lists the notice before the removal paragraph, but the notice happens after removal; gold keeps file order. (In the renumbered gold this step is s8.)
