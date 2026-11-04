# Gold rules for the held-out SOPs

These rules say how to write the gold IR for the three held-out SOPs. They must be written
and fixed **before** the model is run on any of them, so the answer key cannot be shaped by
what the model said.

The three SOPs, each with an empty gold file (`gold_status: DRAFT`, no steps) in `gold/`:

| SOP | Text | Gold file |
|---|---|---|
| A: 29 CFR 1910.333(b)(2) | `osha-1910-333-b2.txt` | `gold/osha-1910-333-b2.ir.json` |
| B: 29 CFR 1910.269(d)(6) to (d)(8)(i) | `osha-1910-269-d6-d8i.txt` | `gold/osha-1910-269-d6-d8i.ir.json` |
| C: 29 CFR 1910.146(d), entry-procedure items | `osha-1910-146-d-entry.txt` | `gold/osha-1910-146-d-entry.ir.json` |

## 1. Quote-span rule

> **TODO (owner): write the quote-span rule here.** It should say how much of the SOP a
> `source_quote` covers: the whole sentence, only the clause that carries the action, whether a
> parenthetical is included, and what to do when one step is spread over two sentences.
> Why it matters: the scorer matches a model step to a gold step by how much their quote words
> overlap (at least 0.5). In Phase 1 one real step was missed only because the gold quoted a long
> sentence and the model quoted a short tail of it. The rule written here is what stops that
> from deciding a score.

## 2. Other rules

Not written yet. The owner adds them here (for example: what counts as a step, how to treat
"shall" statements that describe a result, how to handle Notes), before any model run.

## 3. What is fixed already

- The SOP text files are saved as fetched and are not edited.
- No model has been run on any of them. `generator/eval/cases.ts` lists only the OSHA 1910.147
  Appendix A case; a held-out SOP is added there only after its gold is written and marked
  `REVIEWED`.

## 4. Provenance of the gold files

Gold covers only the text in the saved fixture. Step selection by Shyam; quote text aligned to the fixture by Claude Code before any model run; reviewed by Shyam.
