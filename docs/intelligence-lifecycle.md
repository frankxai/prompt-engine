# Prompt Engine Intelligence Lifecycle (v0.2.0)

`prompt-engine` implements an 8-stage local-first intelligence lifecycle:

`Intent -> Context -> Mission Architecture -> Prompt Compilation -> Execution -> Evaluation -> Learning -> Reusable Capability`

## 1. Ten Task Classes & Strategy Selection

Rather than expanding every prompt into boilerplate, `compileMission()` (`lib/lifecycle.mjs`) selects an optimization strategy per task class (`lib/task-classes.mjs`):

| Task Class | Default Strategy | Goal |
|---|---|---|
| `research` | `structure` | Pin source boundaries, verification rules, and explicit limits |
| `engineering` | `sharpen` | Pin target behavior, non-goals, reproduction test, and verification commands |
| `architecture` | `decompose` | Split boundaries, irreversible decisions, permissions, and cost ceilings |
| `creative-direction` | `sharpen` | Preserve audience transformation and anti-signature constraints |
| `image-video-generation` | `structure` | Enforce subject, camera/lighting, palette, negative constraints, and delivery spec |
| `business-strategy` | `decompose` | Separate verified evidence from hypotheses, unit economics, and human gates |
| `agent-orchestration` | `decompose` | Separate maker vs checker, handoff schemas, stop conditions, and recovery |
| `personal-intelligence` | `sharpen` | Enforce privacy boundaries and non-diagnostic observation framing |
| `autonomous-operations` | `decompose` | Enforce dry-run, fail-closed human gates, idempotency, and run receipts |
| `professional-communication` | `compress` | Strip corporate filler and lead with the concrete ask and next step |

## 2. Local-First vs Hosted Boundary

Every core capability runs **locally at $0 extra API cost**:
- Task classification & strategy selection (`lib/task-classes.mjs`)
- Read-only workspace context & skill discovery (`lib/context-discovery.mjs`)
- 8-stage mission compilation, cost contracts, and evaluation rubric generation (`lib/lifecycle.mjs`)
- Multi-host adaptation across ChatGPT, Claude, Gemini, Codex, OpenCode, and Hermes (`lib/adapters.mjs`)
- SHA-256 Prompt Passports & append-only JSONL history (`lib/passport.mjs`)
- Portable `SKILL.md` generation (`lib/skill-export.mjs`)

Hosted services are optional and reserved strictly for:
1. Remote MCP skill discovery (`https://starlightintelligence.ai/mcp`) when local checkout is absent.
2. Shared team registries, signed entitlement verification, and automated CI regression pipelines.
Never require paid API loops merely to justify a subscription when local deterministic compilation suffices.

## 3. CLI Reference

```bash
node bin/hub.mjs classes --json
node bin/hub.mjs discover --workspace . --prompt "audit mcp auth" --json
node bin/hub.mjs compile --prompt "<request>" --workspace . --json
node bin/hub.mjs adapt --prompt "<request>" --target claude --json
node bin/hub.mjs passport --prompt "<request>" --history .prompt-engine/history.jsonl --json
node bin/hub.mjs export-skill --prompt "<request>" --slug my-workflow --out ./tmp-skills --json
```
