# Error analysis of the held-out results (A, B, C)

Written 4 Nov 2026 for PR 11. **Nothing was changed** in prompts, scorer, thresholds, verb table or gold to produce it. It reads the saved run (`generator/eval/recordings/eval.json`, scored in `docs/generator/evals/2026-11-04.md`).

**The sorting is my judgement, not a measurement.** Each row is one reading of one step. Where a step could go two ways, the reason says so, and the sensitivity section at the end shows how far the numbers move. You may disagree with any row; the totals are computed from the table below, so changing a category changes them.

## Categories

| Code | Meaning |
|---|---|
| (a) | A rule, condition or definition that the model turned into a step. |
| (b) | A real action in the file that your gold left out (your step definition is narrower than the prompt's). |
| (c) | A granularity mismatch: one gold step split into several model steps, or several gold steps merged into one. |
| (d) | Something else. **No row needed it.** |

"Extra" means a model step that matched no gold step. A "miss" is a gold step no model step matched.

## A 1910.333(b)(2): 4 extra model steps

| SOP | Model step | Its quote | Category | Reason | Would a safety trainer expect this as a step? (my view, not a fact) |
|---|---|---|---|---|---|
| A | s1: Determine safe procedures for deenergizing circuits and equipment before deenergizing them. | Safe procedures for deenergizing circuits and equipment shall be determined before circuits or equipment are deenergized. | (b) real action, gold left out | Planning duty in (ii)(A): procedures must be determined before de-energizing. Borderline: an instruction, but not a hands-on step. | Partly. A "know the procedure first" prompt, not a step done at the equipment. |
| A | s6: Make sure each tag carries a statement prohibiting unauthorized operation and tag removal. | Each tag shall contain a statement prohibiting unauthorized operation of the disconnecting means and removal of the tag. | (a) rule/condition/definition made into a step | Content rule for the tag, (iii)(B): what a tag must say. A specification, not an action done to the equipment. | — |
| A | s7: Supplement a tag used without a lock with at least one additional equivalent safety measure. | A tag used without a lock, as permitted by paragraph (b)(2)(iii)(C) of this section, shall be supplemented by at least one additional safety measure that provides a level of safety equivalent to that obtained by the use of a lock. | (a) rule/condition/definition made into a step | Conditional, (iii)(D): applies only when a tag is used without a lock. | — |
| A | s8: Operate the equipment controls or otherwise verify the equipment cannot be restarted. | A qualified person shall operate the equipment operating controls or otherwise verify that the equipment cannot be restarted. | (b) real action, gold left out | Real check in (iv)(A): try the controls or otherwise confirm the equipment cannot restart. Gold has the voltage test but not this check. | Yes. This is the standard "try to start it" check before work. |

## B 1910.269(d)(6)-(d)(8)(i): 14 extra model steps

| SOP | Model step | Its quote | Category | Reason | Would a safety trainer expect this as a step? (my view, not a fact) |
|---|---|---|---|---|---|
| B | s1: Know the type and magnitude of the energy, its hazards, and the means to control it before turning off the equipment. | the authorized employee shall have knowledge of the type and magnitude of the energy, the hazards of the energy to be controlled, and the method or means to control the energy | (a) rule/condition/definition made into a step | Precondition, (6)(i): the employee "shall have knowledge of" the energy. A state of knowing, not an action. | — |
| B | s5: Attach lockout devices so they hold the energy isolating devices in a safe or off position. | Lockout devices shall be attached in a manner that will hold the energy isolating devices in a “safe” or “off” position. | (c) granularity | Sub-paragraph (iv)(A) of the lock/tag instruction. Gold has one step for (iv); the model made one step per sub-paragraph. | — |
| B | s6: Affix tagout devices so they clearly show that operating or moving the isolating devices is prohibited. | Tagout devices shall be affixed in such a manner as will clearly indicate that the operation or movement of energy isolating devices from the “safe” or “off” position is prohibited. | (c) granularity | Sub-paragraph (iv)(B), same as above, for tags. | — |
| B | s7: Fasten the tag at the point where the lock would have been attached on devices that can be locked out. | the tag attachment shall be fastened at the same point at which the lock would have been attached | (a) rule/condition/definition made into a step | Conditional, (iv)(B)(1): "Where tagout devices are used with ... devices designed to be locked out". | — |
| B | s8: Place the tag as close as safely possible to the device, where it is immediately obvious. | the tag shall be located as close as safely possible to the device, in a position that will be immediately obvious to anyone attempting to operate the device | (a) rule/condition/definition made into a step | Conditional, (iv)(B)(2): "Where a tag cannot be affixed directly to the device". | — |
| B | s10: Continue verifying isolation until work is completed or reaccumulation is no longer possible. | verification of isolation shall be continued until the servicing or maintenance is completed or until the possibility of such accumulation no longer exists | (a) rule/condition/definition made into a step | Conditional, (vi): "If there is a possibility of reaccumulation". Gold keeps only the unconditional verify step. | — |
| B | s16: Employer verifies the authorized employee who applied the device is not at the facility. | Verification by the employer that the authorized employee who applied the device is not at the facility | (a) rule/condition/definition made into a step | Element of the exception procedure in (7)(iv) (employee unavailable, device "may be removed"). A condition for a contingency, written as an employer requirement. | — |
| B | s17: Make all reasonable efforts to tell the authorized employee that the device has been removed. | Making all reasonable efforts to contact the authorized employee to inform him or her that his or her lockout or tagout device has been removed | (a) rule/condition/definition made into a step | Same exception procedure, (7)(iv)(B). | — |
| B | s18: Ensure the authorized employee knows of the removal before resuming work at the facility. | Ensuring that the authorized employee has this knowledge before he or she resumes work at that facility | (a) rule/condition/definition made into a step | Same exception procedure, (7)(iv)(C). | — |
| B | s19: Clear the machine or equipment of tools and materials. | Clear the machine or equipment of tools and materials in accordance with paragraph (d)(7)(i) of this section | (b) real action, gold left out | Action in the (8)(i) branch (devices temporarily removed to test). Your "if" rule drops the whole branch. Restates the (7)(i) clearing step by cross-reference. | Yes, but as a separate "temporary removal for testing" branch, not the main flow. |
| B | s20: Remove employees from the machine or equipment area. | Remove employees from the machine or equipment area in accordance with paragraphs (d)(7)(ii) and (d)(7)(iii) of this section | (b) real action, gold left out | Action in the (8)(i) branch. Restates (7)(ii) and (7)(iii) by cross-reference. | Yes, in that branch only. |
| B | s21: Remove the lockout or tagout devices as specified. | Remove the lockout or tagout devices as specified in paragraph (d)(7)(iv) of this section | (b) real action, gold left out | Action in the (8)(i) branch. Restates the removal step (7)(iv) by cross-reference. | Branch only. It repeats a main-flow step. |
| B | s22: Energize and proceed with the testing or positioning. | Energize and proceed with the testing or positioning | (b) real action, gold left out | Action in the (8)(i) branch: energize to test or position. The only new action in the branch. | Yes, as its own branch scenario. |
| B | s23: Deenergize all systems and reapply energy control measures to continue servicing or maintenance. | Deenergize all systems and reapply energy control measures in accordance with paragraph (d)(6) of this section to continue the servicing or maintenance | (b) real action, gold left out | Action in the (8)(i) branch: de-energize and reapply controls (back to (d)(6)). | Yes, in that branch only. |

## C 1910.146(d) entry items: 7 extra model steps and 2 misses

| SOP | Model step | Its quote | Category | Reason | Would a safety trainer expect this as a step? (my view, not a fact) |
|---|---|---|---|---|---|
| C | s1: Specify acceptable entry conditions. | Specifying acceptable entry conditions | (b) real action, gold left out | Item (3)(i): specify acceptable entry conditions. An employer planning duty, listed with the actions you kept ((3)(iii)-(vi)). | No. It is an employer planning duty, not a step in the space. |
| C | s2: Give each authorized entrant or their representative the opportunity to observe monitoring or testing of permit spaces. | Providing each authorized entrant or that employee's authorized representative with the opportunity to observe any monitoring or testing of permit spaces | (b) real action, gold left out | Item (3)(ii): let entrants observe monitoring or testing. A real employer duty; gold took (3)(iii)-(vi) only. | Partly. A briefing point more than a step. |
| C | s7: Test the permit space before entry is authorized to see if acceptable entry conditions exist. | Test conditions in the permit space to determine if acceptable entry conditions exist before entry is authorized to begin | (b) real action, gold left out | Item (5)(i): test conditions before entry is authorized. The general test instruction; gold has only the gas-order steps from (5)(iii). | Yes. Core step. |
| C | s8: Test or monitor the permit space during entry to see that acceptable entry conditions are maintained. | Test or monitor the permit space as necessary to determine if acceptable entry conditions are being maintained during the course of entry operations | (b) real action, gold left out | Item (5)(ii): test or monitor during entry. | Yes. Core step (continuous monitoring). |
| C | s10: Give each authorized entrant or their representative an opportunity to observe pre-entry and later testing or monitoring. | Provide each authorized entrant or that employee's authorized representative an opportunity to observe the pre-entry and any subsequent testing or monitoring of permit spaces | (b) real action, gold left out | Item (5)(iv): observe pre-entry and later testing. Nearly the same duty as s2; the file says it twice, in (3)(ii) and (5)(iv). | Partly. A briefing point; it repeats s2. |
| C | s11: Reevaluate the permit space in the presence of an entrant or representative who requests it. | Reevaluate the permit space in the presence of any authorized entrant or that employee's authorized representative who requests that the employer conduct such reevaluation | (a) rule/condition/definition made into a step | Contingency, (5)(v): happens only when an entrant or representative asks for it. | — |
| C | s12: Immediately give each authorized entrant or their representative the results of any testing. | Immediately provide each authorized entrant or that employee's authorized representative with the results of any testing conducted in accord with paragraph (d) of this section | (b) real action, gold left out | Item (5)(vi): give entrants the test results at once. | Partly. A briefing point; a step in a permit-entry module. |
| C | MISS, gold s4 | gold quote: test first for oxygen | (c) granularity | Gold step s4 ("test first for oxygen"). The model wrote one step for the whole sentence (its s9), and that step matched gold s6, so s4 had nothing left to match. | — |
| C | MISS, gold s5 | gold quote: then for combustible gases and vapors | (c) granularity | Gold step s5 ("then for combustible gases and vapors"). Same cause as s4. | — |

## Totals

| Category | A | B | C | All (27 rows) |
|---|---|---|---|---|
| (a) rule/condition/definition made into a step | 2 | 7 | 1 | **10** |
| (b) real action, gold left out | 2 | 5 | 6 | **13** |
| (c) granularity | 0 | 2 | 2 | **4** |
| (d) other | 0 | 0 | 0 | **0** |
| Rows | 4 | 14 | 9 | **27** (25 extras + 2 misses) |

Of the 25 extras: (a) 10, (b) 13, (c) 2, (d) 0. The 2 misses are both (c).

## What-if precision, if only (a) and (d) extras counted as errors

> **What-if, not the result.** The real result is 48% (23/48) pooled and it is in `2026-11-04.md`. This table re-counts the (b) and (c) extras as acceptable. It does not change the scorer, the bar or any number in the committed table.

| SOP | Extracted | Errors counted: (a) + (d) | What-if precision | Real precision | Bar 0.90 |
|---|---|---|---|---|---|
| A | 13 | 2 | 84.6% (11/13) | 69.2% (9/13) | below |
| B | 23 | 7 | 69.6% (16/23) | 39.1% (9/23) | below |
| C | 12 | 1 | 91.7% (11/12) | 41.7% (5/12) | pass |
| **A-C pooled** | **48** | **10** | **79.2% (38/48)** | 47.9% (23/48) | **below** |

So even if every real action and every granularity difference were forgiven, pooled precision would be about 79%, under the 0.90 bar. Only C (92%) would clear it. **What-if, not the result.**

For recall the same kind of what-if is small: the 2 C misses are both (c). If the model's one step for the oxygen/combustible/toxic sentence counted for all three gold steps, recall would be 25/25. **What-if, not the result.**

### Sensitivity of the what-if to my judgement

- **Strictest reading** (also count as errors: A s1 and C s1 as planning duties, B s5 and s6 as manner specifications, B s19-s23 as a contingency your "if" rule excludes): 19 errors, precision 60.4% (29/48).
- **Most lenient reading** (count as acceptable: B s1 knowledge precondition, B s16-s18 exception-procedure elements, C s11 reevaluation on request): 5 errors, precision 89.6% (43/48).
- Range: 60.4% to 89.6%. **No reading reaches 0.90.** The clearest errors are 5 steps that are plainly conditions or specifications (A s6, A s7, B s7, B s8, B s10).

## Suggestion (mine, not a finding): one shared step definition

**This is a suggestion.** The 27 rows split about half and half: 13 are real actions your gold left out (b), 10 are rules, conditions or preconditions the model made into steps (a), and 4 are step-size differences (c). A narrower prompt alone would fix the (a) rows and some (c), but would leave the 13 (b) rows, and your gold would still disagree with the prompt about what counts. A wider gold alone would take in the (b) rows, but would turn conditions and employer program duties into gold steps, which your own rules exclude, and it still would not fix the (a) rows. The two documents disagree on the same three questions: (1) whether an action inside an "if" branch such as (8)(i) is a step, (2) whether an employer planning duty such as "specify acceptable entry conditions" is a step, and (3) what a step's size is: the prompt says "do not merge separately numbered instructions", so the model made one step per sub-paragraph, while the gold makes one step per action and splits the one oxygen/combustible/toxic sentence into three. I would write one shared step definition that answers those three questions, then derive both the prompt text and `GOLD-RULES.md` from it, so they cannot drift. Two cautions. Any change made after seeing these numbers means A, B and C are no longer held-out, so the new rule should be measured on new held-out SOPs, and today's numbers kept as the baseline. And the choice on the three questions is yours: it depends on what the training module should teach, which I cannot see from the data.

## Stale lines in your `gold_note` fields (listed, not edited)

These notes were written before you dropped entries in commit `c5cc44f`. Quoted exactly from the files:

| File | Note | Why it is stale |
|---|---|---|
| A (`osha-1910-333-b2.ir.json`) | "(3) Verification test for dead and subsequent tester verification are captured as actionable steps." | The tester verification step (old s7, "check the test equipment on a known voltage source") was dropped. Only the voltage test remains (now s5). |
| B (`osha-1910-269-d6-d8i.ir.json`) | "(3) Grounding installation is explicitly an action step even though the current 3D engine room cannot execute grounding." | The grounding step (old s6) and the protective-grounds tool (t2) were dropped. |

**One more I found, which you did not ask about:** B note "(1) Notification comes before shutdown." is also stale, because the notify-before-shutdown step (old s1) was dropped. The C note and the rest of the A and B notes still match the files as far as I can tell.
