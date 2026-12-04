---
name: workflow-to-skill-distiller
description: "Convert a compiled, verified prompt mission and Prompt Passport into a portable agentskills.io-conformant skill directory (SKILL.md, manifest.json, worked example, golden contract, and normal+adversarial eval cases). Use when turning a successful workflow into a reusable skill."
metadata:
  version: "0.2.0"
  author: "Frank Riemer"
  license: "MIT"
---

# Workflow to Skill Distiller

Promote a validated workflow into a self-contained, portable skill package ready for Claude Code, Codex, Gemini CLI, OpenCode, and Hermes.

## Inputs
- `prompt`: Successful workflow goal or compiled mission.
- `slug`: Lowercase kebab-case skill name (1-64 characters).
- `out`: Target parent directory where `<slug>/` will be written.

## Local Execution
```bash
node bin/hub.mjs export-skill --prompt "<request>" --slug my-workflow-skill --out ./exported-skills --json
```

## Generated Files & Safety Gates
- Writes `SKILL.md` (with `Built on SIP` footer), `manifest.json`, `examples/example-01.md`, `tests/contract.md`, and `evals/cases.v1.json`.
- Refuses path traversal outside `--out`, refuses `private` missions unless explicitly authorized, refuses flagged injection patterns, and refuses loader-corrupting dollar-digit tokens.

---
Built on SIP — Starlight Intelligence Protocol.
