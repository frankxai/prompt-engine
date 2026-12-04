---
name: prompt-passport-and-rubric
description: "Generate and verify SHA-256 Prompt Passports, append-only local JSONL version history, and evaluation rubrics (deterministic checks, judge criteria, and negative test cases) for prompts and agent workflows. Use when versioning prompts, auditing prompt tampering, or preparing Promptfoo regression gates."
metadata:
  version: "0.2.0"
  author: "Frank Riemer"
  license: "MIT"
---

# Prompt Passport & Evaluation Rubric

Bind every mission prompt to a deterministic SHA-256 identity, parent revision hash, evaluation status, and append-only local history.

## Inputs
- `prompt` or `mission.json`: Source prompt or compiled mission packet.
- `history_file` (optional): Append-only JSONL ledger path (default `.prompt-engine/history.jsonl`).

## Local Execution
```bash
node bin/hub.mjs passport --prompt "<request>" --history .prompt-engine/history.jsonl --json
```

## Outputs & Verification Rules
- Generates `passport_id` (`pp_<16hex>`), `content_sha256`, `compiled_prompt_sha256`, `evaluation_status` (`untested` | `deterministic-pass` | `benchmarked`), and `evidence_refs`.
- Verification fails closed if any passport field is tampered with after issuance.
- Never promotes `evaluation_status` to `benchmarked` without recorded baseline-vs-challenger evidence.

---
Built on SIP — Starlight Intelligence Protocol.
