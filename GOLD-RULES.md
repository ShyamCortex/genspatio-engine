# Procedure Gold Standard Extraction Rules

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