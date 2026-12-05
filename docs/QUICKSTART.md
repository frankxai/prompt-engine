# Prompt Engine Quickstart

Requires **Node >= 22.0.0**. All core compilation, passport hashing, and skill exports run locally at zero API cost.

## Install to first result in 3 commands

From a local clone (or swap `node bin/hub.mjs` for `npx @frankxai/prompt-engine` once published):

```bash
# 1. Inspect or install the 13 prompt agents into ~/.claude/agents (dry-run shown; drop --dry-run to write)
node bin/hub.mjs install --dry-run --json

# 2. Compile a prompt through the 8-stage intelligence lifecycle + SHA-256 Prompt Passport
node bin/hub.mjs compile --prompt "Review MCP tool permissions before deploy" --workspace . --json

# 3. Adapt the mission for a target host (claude, codex, gemini, opencode, hermes, chatgpt)
node bin/hub.mjs adapt --prompt "Design an agent stop-condition gate" --target codex --json
```

Optional next steps for versioning and portable skills:

```bash
# Append a Prompt Passport revision to local JSONL history
node bin/hub.mjs passport --prompt "Audit MCP server auth" --history .prompt-engine/history.jsonl --json

# Distill a compiled workflow into a portable SKILL.md package
node bin/hub.mjs export-skill --prompt "Audit MCP server auth" --slug mcp-auth-audit --out ./exported-skills --json

# Audit a workspace for instruction bloat, MCP security hygiene, and portable skills
node bin/hub.mjs doctor --workspace . --json

# Run deterministic zero-dollar benchmark across all 10 task classes and safety guards
node bin/hub.mjs benchmark --json

# Generate a Turn-0 Repository Atlas for agents & humans
node bin/hub.mjs repo-map --workspace . --json

# Compile a fail-closed integration blueprint (composio, n8n, cloudflare, vercel, github-actions)
node bin/hub.mjs export-blueprint --prompt "Orchestrate PR quality gate with approval" --target n8n --json

# Plan non-overlapping Maker != Checker swarm lanes across repositories
node bin/hub.mjs swarm-plan --prompt "Upgrade edge APIs and blueprints" --repos prompt-engine,agentic-ops --json

# Run zero-dependency STDIO MCP server (6 read-only/local tools)
node bin/mcp.mjs
```

## Host compatibility

Statuses below match the isolated sandbox verification receipt in [INSTALL_TEST_RECEIPT_2026-12-04.json](./INSTALL_TEST_RECEIPT_2026-12-04.json). No live home directories (`~/.claude`, `~/.codex`, `~/.gemini`, `~/.config/opencode`, `~/.hermes`) are modified during automated verification.

| Target | Status | Local CLI Probe | Verified Surface | Notes |
|---|---|---|---|---|
| `claude` | `VERIFIED_LOCAL_INSTALL` | `2.1.333 (Claude Code)` | `.claude-plugin/plugin.json`, `install` -> `.claude/agents/*.md` (13), `.claude/skills/*/SKILL.md` | Native `install` + idempotent re-run verified in sandbox. Sterile `claude -p` smoke check executed and returned `api_error` (`Login expired` in local profile). |
| `codex` | `VERIFIED_ADAPTER_BUNDLE` | `codex-cli 0.174.0` | `.codex-plugin/plugin.json`, `.agents/skills/*/SKILL.md`, `adapt --target codex` | Manifest, adapted prompt, and skill bundle verified in sandbox; native `codex plugin install` not run against live `~/.codex`. |
| `gemini` | `VERIFIED_ADAPTER_BUNDLE` | `0.60.0` | `.gemini/skills/*/SKILL.md`, `adapt --target gemini` | Adapted directives and skill bundle verified in sandbox; live `~/.gemini` left untouched. |
| `opencode` | `VERIFIED_ADAPTER_BUNDLE` | `opencode v2.2.5` | `.opencode/skills/*/SKILL.md`, `opencode.json`, `adapt --target opencode` | Adapted local contract, JSON config, and skill bundle verified in sandbox. |
| `hermes` | `VERIFIED_ADAPTER_BUNDLE` | `Hermes Agent v0.21.3 (2026.9.14)` | `.hermes/skills/*/SKILL.md`, `adapt --target hermes` | Adapted progressive-disclosure contract and skill bundle verified in sandbox. |
| `chatgpt` | `DOCUMENTED_MANUAL` | N/A (no local CLI) | `adapt --target chatgpt` + manual paste fallback | Emits Project Instructions with explicit manual paste fallback when workspace MCP is unavailable. |

## Verification commands

```bash
npm test
npm run validate -- test/fixtures/synthetic-catalog.json
npm run verify:plugin
node scripts/verify-host-installs.mjs
```

See [intelligence-lifecycle.md](./intelligence-lifecycle.md) for the 8-stage compiler and [cross-ai-guide.md](./cross-ai-guide.md) for manual role-prompt templates.
