---
name: prompt-model-adapter
description: "Adapt a compiled mission prompt into runtime-ready variants for ChatGPT, Claude, Gemini, Codex, OpenCode, and Hermes with exact prerequisites, missing-skill manual fallbacks, conflict checks, and private-to-public export guards. Use when porting a prompt or workflow across AI hosts."
metadata:
  version: "0.2.0"
  author: "Frank Riemer"
  license: "MIT"
---

# Prompt Model & Harness Adapter

Compile one canonical mission into host-specific variants across ChatGPT, Claude, Gemini, Codex, OpenCode, and Hermes without duplicating business logic.

## Supported Targets
- `chatgpt`: Project Instructions / MCP connector variant + manual paste fallback when MCP is unavailable.
- `claude`: Structured XML/markdown mission + tool/skill prerequisites (omits deprecated prefill patterns).
- `gemini`: Top-loaded system directives + untrusted-data boundary + thinking/output turn ceiling.
- `codex`: Lean task contract + explicit completion boundary for `.agents/skills` / Codex plugins.
- `opencode`: Local sterile configuration contract for `.opencode/skills`.
- `hermes`: Progressive-disclosure skill invocation for `~/.hermes/skills`.

## Local Execution
```bash
node bin/hub.mjs adapt --prompt "<request>" --target claude --json
```

## Safety & Honesty Rules
- Never claim a named skill is loaded unless local context discovery verified its presence.
- Refuse exporting a `private` mission to a `public` destination.
- Detect and reject deprecated host patterns or conflicting instructions before emitting output.

---
Built on SIP — Starlight Intelligence Protocol.
