import { createHash } from 'node:crypto';
import { appendFileSync, existsSync, mkdirSync, readFileSync } from 'node:fs';
import path from 'node:path';

function canonical(value) {
  if (Array.isArray(value)) return value.map(canonical);
  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.keys(value)
        .sort()
        .map((k) => [k, canonical(value[k])])
    );
  }
  return value;
}

export function canonicalSha256(value) {
  return createHash('sha256').update(JSON.stringify(canonical(value))).digest('hex');
}

export function createPromptPassport(mission, options = {}) {
  const stage1 = mission.lifecycle.stage_1_intent;
  const stage3 = mission.lifecycle.stage_3_mission_architecture;
  const stage4 = mission.lifecycle.stage_4_prompt_compilation;
  const body = {
    schema_version: '1.0.0',
    mission_id: mission.mission_id,
    version: options.version ?? '1.0.0',
    parent_sha256: options.parentSha256 ?? null,
    visibility: mission.visibility,
    task_class: stage1.task_class,
    strategy: stage3.strategy,
    input_tokens_est: stage4.input_tokens_est,
    compiled_tokens_est: stage4.compiled_tokens_est,
    expansion_ratio: stage4.expansion_ratio,
    compiled_prompt_sha256: createHash('sha256').update(stage4.compiled_prompt).digest('hex'),
    acceptance_criteria: stage4.acceptance_criteria,
    evidence_contract: stage4.evidence_contract,
    cost_contract: stage4.cost_contract,
    adapters_supported: options.adapters ?? ['chatgpt', 'claude', 'gemini', 'codex', 'opencode', 'hermes'],
    evaluation_status: options.evaluationStatus ?? 'untested',
    evidence_refs: Array.isArray(options.evidenceRefs) ? options.evidenceRefs : [],
    created_at: options.createdAt ?? new Date().toISOString(),
  };
  const digest = canonicalSha256(body);
  return {
    passport_id: `pp_${digest.slice(0, 16)}`,
    content_sha256: digest,
    ...body,
  };
}

export function verifyPromptPassport(passport) {
  if (!passport || typeof passport !== 'object') {
    throw new Error('Passport must be an object.');
  }
  const { passport_id, content_sha256, ...body } = passport;
  const recomputed = canonicalSha256(body);
  if (content_sha256 !== recomputed || passport_id !== `pp_${recomputed.slice(0, 16)}`) {
    throw new Error('Prompt passport hash verification failed: content was modified.');
  }
  return true;
}

export function appendHistory(historyPath, passport, note = '') {
  verifyPromptPassport(passport);
  const abs = path.resolve(historyPath);
  mkdirSync(path.dirname(abs), { recursive: true });
  const entry = {
    recorded_at: new Date().toISOString(),
    passport_id: passport.passport_id,
    content_sha256: passport.content_sha256,
    parent_sha256: passport.parent_sha256,
    version: passport.version,
    task_class: passport.task_class,
    strategy: passport.strategy,
    evaluation_status: passport.evaluation_status,
    note: String(note ?? ''),
  };
  appendFileSync(abs, `${JSON.stringify(entry)}\n`, 'utf8');
  return entry;
}

export function readHistory(historyPath) {
  const abs = path.resolve(historyPath);
  if (!existsSync(abs)) return [];
  const lines = readFileSync(abs, 'utf8').split(/\r?\n/).filter(Boolean);
  return lines.map((line) => JSON.parse(line));
}
