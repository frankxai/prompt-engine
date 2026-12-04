// Canonical taxonomy of the 10 professional task classes and optimization strategies.
// Selecting the right strategy prevents gratuitous prompt bloat.

export const STRATEGIES = Object.freeze({
  compress: {
    id: 'compress',
    label: 'Compress & Sharpen',
    description: 'Trim filler, throat-clearing, and hedging so concise intent lands immediately.',
    targetExpansionMax: 0.95,
  },
  sharpen: {
    id: 'sharpen',
    label: 'Sharpen Constraints',
    description: 'Keep prompt compact while pinning exact inputs, outputs, and failure modes.',
    targetExpansionMax: 1.4,
  },
  structure: {
    id: 'structure',
    label: 'Structured Packet',
    description: 'Compile requirements into explicit sections, acceptance criteria, and evidence contracts.',
    targetExpansionMax: 2.2,
  },
  decompose: {
    id: 'decompose',
    label: 'Mission Decomposition',
    description: 'Break multi-stage goals into bounded steps with human gates, cost ceilings, and verification.',
    targetExpansionMax: 3.0,
  },
});

export const TASK_CLASSES = Object.freeze({
  research: {
    id: 'research',
    label: 'Research',
    default_strategy: 'structure',
    recommended_model_tier: 'high-reasoning',
    recommended_skills: ['arxiv-paper-to-brief', 'claim-verification', 'context-engineering'],
    required_sections: ['Research Question', 'Source Boundaries', 'Verification Rules', 'Unknowns & Limits'],
    anti_patterns: ['Unverified claims presented as fact', 'Invented statistics or uplift percentages', 'Conflating primary sources with summaries'],
    default_acceptance_checks: [
      'Every factual claim cites an inspected file, URL, or tool output.',
      'Missing or contradictory evidence is labeled explicitly as unverified.',
      'Scope, sample size, and limits are stated separately from conclusions.',
    ],
    default_evidence_contract: {
      required_artifacts: ['source-table', 'verified-claims-list', 'open-questions'],
      independent_check_required: true,
      allow_unverified_estimates: false,
    },
    keywords: ['research', 'compare', 'benchmark', 'literature', 'paper', 'arxiv', 'survey', 'evidence', 'audit sources', 'investigate', 'market'],
  },
  engineering: {
    id: 'engineering',
    label: 'Engineering',
    default_strategy: 'sharpen',
    recommended_model_tier: 'code-capable',
    recommended_skills: ['agent-stop-conditions', 'fail-closed-eval-gate', 'tdd-workflow'],
    required_sections: ['Target Behavior', 'Scope & Non-Goals', 'Tests to Reproduce', 'Verification Commands'],
    anti_patterns: ['Editing unrelated files', 'Skipping reproduction tests', 'Adding unrequested dependencies'],
    default_acceptance_checks: [
      'Bug or behavior is reproduced with an automated test before/with implementation.',
      'Only scoped files are modified; existing tests remain green.',
      'Exact test commands and observed pass/fail counts are reported.',
    ],
    default_evidence_contract: {
      required_artifacts: ['diff', 'test-output', 'changed-files'],
      independent_check_required: true,
      allow_unverified_estimates: false,
    },
    keywords: ['implement', 'fix', 'bug', 'refactor', 'test', 'cli', 'api', 'typescript', 'javascript', 'python', 'build', 'ci', 'pr', 'code'],
  },
  architecture: {
    id: 'architecture',
    label: 'Architecture',
    default_strategy: 'decompose',
    recommended_model_tier: 'high-reasoning',
    recommended_skills: ['agent-design-review', 'mcp-architecture', 'mcp-least-privilege', 'model-routing'],
    required_sections: ['System Boundary', 'Irreversible Decisions', 'Security & Permissions', 'Cost & Failure Modes', 'Acceptance Gates'],
    anti_patterns: ['One frontier model for every step', 'Tool/integration spaghetti', 'Missing blast-radius or rollback plan'],
    default_acceptance_checks: [
      'System boundaries, data ownership, and least-privilege permissions are explicit.',
      'Trade-offs, rejected alternatives, and rollback path are documented.',
      'Model routing and cost ceiling match workload sensitivity.',
    ],
    default_evidence_contract: {
      required_artifacts: ['architecture-decision-record', 'boundary-diagram', 'risk-register'],
      independent_check_required: true,
      allow_unverified_estimates: false,
    },
    keywords: ['architecture', 'system design', 'mcp', 'schema', 'security', 'auth', 'boundary', 'scale', 'deployment', 'multi-cloud', 'adr', 'infrastructure'],
  },
  'creative-direction': {
    id: 'creative-direction',
    label: 'Creative Direction',
    default_strategy: 'sharpen',
    recommended_model_tier: 'creative-reasoning',
    recommended_skills: ['brand-voice', 'voice-anti-slop', 'design-coherence'],
    required_sections: ['Audience & Transformation', 'Creative Reference & Constraints', 'Anti-Signature (Avoid)', 'Review Criteria'],
    anti_patterns: ['Generic AI prestige filler', 'Rhetorical contrast crutches', 'Decorative complexity without job clarity'],
    default_acceptance_checks: [
      'Voice, visual direction, and concrete material constraints are preserved.',
      'Anti-signature cliches and banned phrases are absent.',
      'Output fulfills the intended audience transformation cleanly.',
    ],
    default_evidence_contract: {
      required_artifacts: ['creative-brief', 'draft-artifact', 'editorial-check'],
      independent_check_required: false,
      allow_unverified_estimates: false,
    },
    keywords: ['creative direction', 'brand', 'narrative', 'editorial', 'story', 'design', 'typography', 'copy', 'voice', 'aesthetic', 'landing page'],
  },
  'image-video-generation': {
    id: 'image-video-generation',
    label: 'Image & Video Generation',
    default_strategy: 'structure',
    recommended_model_tier: 'multimodal',
    recommended_skills: ['acos-visual-gen', 'arcanea-book-cover', 'hyperframes'],
    required_sections: ['Subject & Composition', 'Camera, Light & Material', 'Palette & Continuity Refs', 'Negative Constraints', 'Delivery Spec'],
    anti_patterns: ['Underspecified subject/lighting', 'Text baked into raster when code overlay belongs', 'Missing aspect ratio or continuity lock'],
    default_acceptance_checks: [
      'Intent-led packet includes subject, camera/framing, lighting/material, palette, and negative constraints.',
      'Aspect ratio, resolution, and provenance metadata fields are specified.',
      'Generated media requires visual inspection before release.',
    ],
    default_evidence_contract: {
      required_artifacts: ['generation-packet', 'provenance-metadata', 'visual-inspection-note'],
      independent_check_required: false,
      allow_unverified_estimates: false,
    },
    keywords: ['image', 'video', 'render', 'storyboard', 'thumbnail', 'cover art', 'illustration', 'animation', 'veo', 'nano banana', 'remotion', 'shot list'],
  },
  'business-strategy': {
    id: 'business-strategy',
    label: 'Business Strategy',
    default_strategy: 'decompose',
    recommended_model_tier: 'high-reasoning',
    recommended_skills: ['agentic-income', 'pricing-analysis', 'market-validation'],
    required_sections: ['Customer Job & Alternative', 'Unit Economics & Cost Floor', 'Distribution & Conversion Path', 'Falsifiable Milestones'],
    anti_patterns: ['Invented conversion rates or ROI multiples', 'Live commerce changes without owner gate', 'Pricing without competitor/cost evidence'],
    default_acceptance_checks: [
      'Distinguishes verified market data from unapproved hypotheses.',
      'Includes delivery cost, margin sensitivity, and serious named alternatives.',
      'Money, pricing, and public offer activations remain behind an explicit human gate.',
    ],
    default_evidence_contract: {
      required_artifacts: ['strategy-memo', 'economics-table', 'open-founder-decisions'],
      independent_check_required: true,
      allow_unverified_estimates: false,
    },
    keywords: ['pricing', 'business', 'commercial', 'gtm', 'go-to-market', 'monetize', 'revenue', 'offer', 'market', 'unit economics', 'competitor', 'launch'],
  },
  'agent-orchestration': {
    id: 'agent-orchestration',
    label: 'Agent Orchestration',
    default_strategy: 'decompose',
    recommended_model_tier: 'high-reasoning',
    recommended_skills: ['agentic-orchestration', 'agent-stop-conditions', 'run-receipt'],
    required_sections: ['Role Split (Maker vs Checker)', 'Handoff Contracts', 'Stop Conditions & Budgets', 'Recovery on Failure'],
    anti_patterns: ['Swarming without independent context need', 'Maker grading own work', 'Unbounded retries or missing termination caps'],
    default_acceptance_checks: [
      'Each agent owns an exclusive write lane or read-only verification scope.',
      'Max turns, max budget, and failure escalation paths are explicit.',
      'Completion requires artifact + check receipts, not activity counts.',
    ],
    default_evidence_contract: {
      required_artifacts: ['role-topology', 'handoff-schema', 'stop-contract', 'run-receipt'],
      independent_check_required: true,
      allow_unverified_estimates: false,
    },
    keywords: ['orchestrate', 'multi-agent', 'swarm', 'subagent', 'handoff', 'workflow', 'delegation', 'coordinator', 'maker', 'checker', 'pipeline'],
  },
  'personal-intelligence': {
    id: 'personal-intelligence',
    label: 'Personal Intelligence',
    default_strategy: 'sharpen',
    recommended_model_tier: 'balanced',
    recommended_skills: ['vault-management', 'second-brain-os', 'prompt-psyche-cartographer'],
    required_sections: ['User Context & Privacy Boundary', 'Desired Reflection or Knowledge Output', 'Sovereignty & Non-Diagnosis Guardrail'],
    anti_patterns: ['Clinical diagnosis language', 'Leaking private vault notes to public destinations', 'Overriding user agency with verdicts'],
    default_acceptance_checks: [
      'Private personal data stays strictly local or within explicitly approved private boundaries.',
      'Observations stay separate from interpretations; no clinical/diagnostic claims.',
      'Output produces structured, reusable personal notes or next actions.',
    ],
    default_evidence_contract: {
      required_artifacts: ['private-boundary-check', 'structured-note'],
      independent_check_required: false,
      allow_unverified_estimates: false,
    },
    keywords: ['personal', 'second brain', 'obsidian', 'journal', 'habit', 'memory vault', 'reflection', 'learning plan', 'knowledge base', 'ifs', 'values'],
  },
  'autonomous-operations': {
    id: 'autonomous-operations',
    label: 'Autonomous Operations',
    default_strategy: 'decompose',
    recommended_model_tier: 'balanced',
    recommended_skills: ['agent-stop-conditions', 'run-receipt', 'fail-closed-eval-gate'],
    required_sections: ['Allowed Scope & Blast Radius', 'Idempotency & Spend Ceilings', 'Human Approval Gates', 'Receipt & Audit Log'],
    anti_patterns: ['Fail-open money/deploy transitions', 'Unbounded loops or crons enabled by default', 'Claiming running status without execution ID'],
    default_acceptance_checks: [
      'Destructive, spend, credential, or public publish actions fail closed behind human approval.',
      'Dry-run / preflight runs before side effects and emits a deterministic receipt.',
      'Queue, run, block, and failure states are recorded with timestamps and IDs.',
    ],
    default_evidence_contract: {
      required_artifacts: ['preflight-receipt', 'stop-conditions', 'audit-log'],
      independent_check_required: true,
      allow_unverified_estimates: false,
    },
    keywords: ['autonomous', 'cron', 'schedule', 'ops', 'deploy', 'monitor', 'watchdog', 'gate', 'preflight', 'receipt', 'queue', 'automation', 'ci/cd'],
  },
  'professional-communication': {
    id: 'professional-communication',
    label: 'Professional Communication',
    default_strategy: 'compress',
    recommended_model_tier: 'fast-balanced',
    recommended_skills: ['get-to-the-point', 'humanizer', 'frank-brand-editor'],
    required_sections: ['Reader & Ask', 'Key Facts Only', 'Concrete Next Step'],
    anti_patterns: ['Corporate filler ("circle back", "synergize")', 'Over-long prompt expansion on simple emails', 'Inventing promises or deadlines'],
    default_acceptance_checks: [
      'Output is shorter or sharper than bloated input and leads with the concrete ask.',
      'Zero buzzwords, hedging, or fabricated commitments.',
      'Tone matches recipient relationship and channel.',
    ],
    default_evidence_contract: {
      required_artifacts: ['compressed-message', 'token-delta-check'],
      independent_check_required: false,
      allow_unverified_estimates: false,
    },
    keywords: ['email', 'slack', 'memo', 'update', 'reply', 'message', 'announcement', 'stakeholder', 'status report', 'executive summary', 'communication'],
  },
});

export const TASK_CLASS_IDS = Object.freeze(Object.keys(TASK_CLASSES));

export function getTaskClass(id) {
  if (!id || !Object.hasOwn(TASK_CLASSES, id)) {
    throw new Error(`Unknown task class "${id}". Valid classes: ${TASK_CLASS_IDS.join(', ')}.`);
  }
  return TASK_CLASSES[id];
}

export function classifyTask(promptText, explicitTaskClass = null) {
  if (explicitTaskClass) {
    const spec = getTaskClass(explicitTaskClass);
    return {
      task_class: spec.id,
      strategy: spec.default_strategy,
      confidence: 1.0,
      source: 'explicit',
      matched_signals: [],
    };
  }
  const normalized = String(promptText ?? '').toLowerCase();
  if (!normalized.trim()) {
    throw new Error('Cannot classify an empty prompt.');
  }

  let best = null;
  const scores = [];
  for (const spec of Object.values(TASK_CLASSES)) {
    const matched = spec.keywords.filter((kw) => normalized.includes(kw));
    // Give multi-word exact matches slightly higher weight than single generic words.
    const score = matched.reduce((sum, kw) => sum + (kw.includes(' ') ? 2 : 1), 0);
    scores.push({ id: spec.id, score, matched });
    if (!best || score > best.score) {
      best = { id: spec.id, score, matched };
    }
  }

  // Deterministic tie-breaker & low-signal fallback:
  // Short conversational asks default to professional-communication (compress),
  // technical prompts default to engineering (sharpen).
  if (!best || best.score === 0) {
    const looksTechnical = /\b(code|repo|function|error|stack|file|json|sql|server|test|branch)\b/.test(normalized);
    const fallbackId = looksTechnical ? 'engineering' : 'professional-communication';
    const fallback = TASK_CLASSES[fallbackId];
    return {
      task_class: fallback.id,
      strategy: fallback.default_strategy,
      confidence: 0.35,
      source: 'fallback',
      matched_signals: [],
    };
  }

  const spec = TASK_CLASSES[best.id];
  const wordCount = normalized.trim().split(/\s+/).length;
  // If user gave a crisp, very short non-architectural prompt, avoid over-decomposing unless requested.
  let strategy = spec.default_strategy;
  if (wordCount <= 8 && strategy === 'decompose' && best.score < 2) {
    strategy = 'sharpen';
  }
  const confidence = Math.min(0.95, Number((0.45 + best.score * 0.12).toFixed(2)));
  return {
    task_class: spec.id,
    strategy,
    confidence,
    source: 'heuristic-classifier',
    matched_signals: best.matched,
  };
}
