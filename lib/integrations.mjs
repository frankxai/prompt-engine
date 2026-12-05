import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { canonicalSha256 } from './passport.mjs';

export const BLUEPRINT_TARGETS = Object.freeze([
  'composio',
  'n8n',
  'cloudflare',
  'vercel',
  'github-actions',
]);

const SLUG_RE = /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/;

function sanitizeSlug(raw, fallback) {
  const candidate = String(raw ?? fallback ?? 'starlight-mission')
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
  if (SLUG_RE.test(candidate)) return candidate;
  return 'starlight-mission';
}

function assertBlueprintSafe(mission, options = {}) {
  if (!mission || typeof mission !== 'object' || !mission.lifecycle) {
    throw new Error('Compiled mission object is required.');
  }
  if (options.destinationVisibility !== undefined && !['public', 'private'].includes(options.destinationVisibility)) {
    throw new Error(`Invalid destinationVisibility: ${options.destinationVisibility}`);
  }
  if (mission.visibility === 'private' && options.destinationVisibility !== 'private') {
    throw new Error('Private mission requires an explicit destinationVisibility="private" boundary before exporting blueprints.');
  }
  const injection = mission.lifecycle.stage_1_intent?.injection_scan;
  if (!injection || injection.safe !== true) {
    const patterns = Array.isArray(injection?.flagged_patterns) ? injection.flagged_patterns.join(', ') : 'unsafe-input';
    throw new Error(`Refused blueprint export due to flagged instruction-injection patterns: ${patterns}.`);
  }
  const compiledPrompt = mission.lifecycle.stage_4_prompt_compilation?.compiled_prompt ?? '';
  if (!String(compiledPrompt).trim()) {
    throw new Error('Compiled prompt is empty.');
  }
}

function buildComposioBlueprint(mission, slug) {
  const stage1 = mission.lifecycle.stage_1_intent;
  const stage4 = mission.lifecycle.stage_4_prompt_compilation;
  return {
    schema_version: 'composio.blueprint.v1',
    mission_id: mission.mission_id,
    slug,
    task_class: stage1.task_class,
    allowed_toolkits: ['github', 'notion', 'linear'],
    read_only_default: true,
    approval_required_actions: [
      'github_merge_pull_request',
      'notion_delete_database_entry',
      'slack_post_external_announcement',
      'stripe_or_polar_charge_or_refund',
    ],
    env_refs: ['COMPOSIO_API_KEY', 'COMPOSIO_ENTITY_ID'],
    acceptance_criteria: stage4.acceptance_criteria,
    compiled_instruction_preview: stage4.compiled_prompt.slice(0, 600),
  };
}

function buildN8nBlueprint(mission, slug) {
  const stage1 = mission.lifecycle.stage_1_intent;
  const stage4 = mission.lifecycle.stage_4_prompt_compilation;
  const title = `Starlight Ops Gate — ${slug}`;
  return {
    name: title,
    active: false,
    settings: { executionOrder: 'v1', saveManualExecutions: true },
    meta: {
      templateCredsSetupCompleted: false,
      starlight_mission_id: mission.mission_id,
      starlight_task_class: stage1.task_class,
    },
    nodes: [
      {
        id: 'trigger_manual',
        name: 'Manual or Authenticated Trigger',
        type: 'n8n-nodes-base.manualTrigger',
        typeVersion: 1,
        position: [220, 300],
        parameters: {},
      },
      {
        id: 'guard_contract',
        name: 'Starlight Mission Guardrail',
        type: 'n8n-nodes-base.code',
        typeVersion: 2,
        position: [460, 300],
        parameters: {
          jsCode: [
            `const expectedMission = ${JSON.stringify(mission.mission_id)};`,
            'const item = $input.first()?.json ?? {};',
            'const requiresHumanGate = /deploy|merge|spend|publish|delete/i.test(String(item.action || ""));',
            'return [{ json: { ...item, mission_id: expectedMission, requiresHumanGate, checkedAt: new Date().toISOString() } }];',
          ].join('\n'),
        },
      },
      {
        id: 'human_gate',
        name: 'Human Approval Gate',
        type: 'n8n-nodes-base.if',
        typeVersion: 2,
        position: [700, 300],
        parameters: {
          conditions: {
            boolean: [{ value1: '={{$json.requiresHumanGate}}', value2: false }],
          },
        },
      },
      {
        id: 'receipt_logger',
        name: 'Structured Receipt Output',
        type: 'n8n-nodes-base.set',
        typeVersion: 3,
        position: [960, 300],
        parameters: {
          assignments: {
            assignments: [
              { name: 'status', type: 'string', value: 'dry-run-verified' },
              { name: 'acceptance_count', type: 'number', value: stage4.acceptance_criteria.length },
            ],
          },
        },
      },
    ],
    connections: {
      'Manual or Authenticated Trigger': {
        main: [[{ node: 'Starlight Mission Guardrail', type: 'main', index: 0 }]],
      },
      'Starlight Mission Guardrail': {
        main: [[{ node: 'Human Approval Gate', type: 'main', index: 0 }]],
      },
      'Human Approval Gate': {
        main: [[{ node: 'Structured Receipt Output', type: 'main', index: 0 }], []],
      },
    },
  };
}

function buildCloudflareBlueprint(mission, slug) {
  const safeName = slug.replace(/[^a-z0-9-]/g, '-');
  const wrangler_toml = [
    `name = "${safeName}-worker"`,
    'main = "worker.mjs"',
    'compatibility_date = "2026-10-01"',
    '',
    '[ai]',
    'binding = "AI"',
    '',
    '[[ratelimits]]',
    'name = "PLAN_RATE"',
    'namespace_id = "1001"',
    'simple = { limit = 3, period = 60 }',
    '',
    '[vars]',
    `MISSION_ID = "${mission.mission_id}"`,
    'EXECUTION_ENABLED = "false"',
  ].join('\n');

  const worker_entrypoint_js = [
    'const HEADERS = {',
    "  'content-type': 'application/json; charset=utf-8',",
    "  'cache-control': 'no-store',",
    "  'x-content-type-options': 'nosniff',",
    "  'x-frame-options': 'DENY',",
    "  'content-security-policy': \"default-src 'none'; frame-ancestors 'none'\",",
    '};',
    '',
    'export default {',
    '  async fetch(request, env) {',
    '    const url = new URL(request.url);',
    "    if (request.method === 'GET' && url.pathname === '/health') {",
    `      return new Response(JSON.stringify({ ok: true, mission_id: ${JSON.stringify(mission.mission_id)}, execution_enabled: false }), { headers: HEADERS });`,
    '    }',
    "    if (url.pathname.startsWith('/v1/execute')) {",
    "      return new Response(JSON.stringify({ ok: false, error: 'execution_disabled_human_gate_required' }), { status: 403, headers: HEADERS });",
    '    }',
    "    return new Response(JSON.stringify({ ok: false, error: 'not_found' }), { status: 404, headers: HEADERS });",
    '  },',
    '};',
  ].join('\n');

  return {
    schema_version: 'cloudflare.worker-blueprint.v1',
    mission_id: mission.mission_id,
    slug: safeName,
    wrangler_toml,
    worker_entrypoint_js,
    env_refs: ['CLOUDFLARE_API_TOKEN', 'CLOUDFLARE_ACCOUNT_ID'],
  };
}

function buildVercelBlueprint(mission, slug) {
  const vercel_json = {
    $schema: 'https://openapi.vercel.sh/vercel.json',
    framework: 'nextjs',
    functions: {
      'app/api/starlight/compile/route.ts': {
        maxDuration: 15,
      },
    },
    headers: [
      {
        source: '/api/starlight/(.*)',
        headers: [
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'X-Frame-Options', value: 'DENY' },
          { key: 'Cache-Control', value: 'no-store' },
        ],
      },
    ],
  };

  const api_route_ts = [
    "import { NextResponse } from 'next/server';",
    '',
    'export async function POST(request: Request) {',
    '  const expected = process.env.STARLIGHT_OPERATOR_TOKEN;',
    '  if (!expected) {',
    "    return NextResponse.json({ ok: false, error: 'server_token_unconfigured' }, { status: 503 });",
    '  }',
    "  const token = request.headers.get('authorization');",
    '  if (!token || token !== `Bearer ${expected}`) {',
    "    return NextResponse.json({ ok: false, error: 'unauthorized' }, { status: 401 });",
    '  }',
    '  const body = await request.json().catch(() => null);',
    "  if (!body || typeof body.prompt !== 'string' || body.prompt.trim().length < 8) {",
    "    return NextResponse.json({ ok: false, error: 'invalid_prompt' }, { status: 400 });",
    '  }',
    `  return NextResponse.json({ ok: true, mission_id: ${JSON.stringify(mission.mission_id)}, mode: 'dry_run_only', execution_enabled: false });`,
    '}',
  ].join('\n');

  return {
    schema_version: 'vercel.blueprint.v1',
    mission_id: mission.mission_id,
    slug,
    vercel_json,
    api_route_ts,
    env_refs: ['VERCEL_TOKEN', 'STARLIGHT_OPERATOR_TOKEN'],
  };
}

function buildGithubActionsBlueprint(mission, slug) {
  const workflow_yaml = [
    `name: Starlight Quality & Gate (${slug})`,
    'on:',
    '  pull_request:',
    '    branches: [main]',
    'permissions:',
    '  contents: read',
    '  pull-requests: read',
    'jobs:',
    '  verify-intelligence:',
    '    runs-on: ubuntu-latest',
    '    timeout-minutes: 10',
    '    steps:',
    '      - uses: actions/checkout@v4',
    '      - uses: actions/setup-node@v4',
    '        with:',
    "          node-version: '22'",
    '      - run: npm test',
    '      - run: npx @frankxai/prompt-engine doctor --workspace . --json',
    '      - run: npx @frankxai/prompt-engine benchmark --json',
  ].join('\n');

  return {
    schema_version: 'github-actions.blueprint.v1',
    mission_id: mission.mission_id,
    slug,
    workflow_yaml,
    env_refs: ['GITHUB_TOKEN'],
  };
}

/**
 * Compile a safe, fail-closed frontier integration blueprint for Composio, n8n, Cloudflare Workers,
 * Vercel AI Ops routes, or GitHub Actions CI without embedding credentials.
 */
export function exportIntegrationBlueprint(mission, target, options = {}) {
  if (!BLUEPRINT_TARGETS.includes(target)) {
    throw new Error(`Unsupported blueprint target "${target}". Supported: ${BLUEPRINT_TARGETS.join(', ')}.`);
  }
  assertBlueprintSafe(mission, options);

  const fallbackSlug = mission.lifecycle.stage_8_reusable_capability?.skill_slug_suggestion ?? 'starlight-mission';
  const slug = sanitizeSlug(options.slug, fallbackSlug);

  let artifact;
  if (target === 'composio') artifact = buildComposioBlueprint(mission, slug);
  else if (target === 'n8n') artifact = buildN8nBlueprint(mission, slug);
  else if (target === 'cloudflare') artifact = buildCloudflareBlueprint(mission, slug);
  else if (target === 'vercel') artifact = buildVercelBlueprint(mission, slug);
  else artifact = buildGithubActionsBlueprint(mission, slug);

  let writtenPath = null;
  if (options.outDir) {
    const outRoot = path.resolve(options.outDir);
    const filename = target === 'n8n' ? `${slug}.n8n.workflow.json` : `${slug}.${target}.json`;
    const candidate = path.resolve(outRoot, filename);
    if (!candidate.startsWith(outRoot + path.sep)) {
      throw new Error('Refused path traversal outside --out directory.');
    }
    if (existsSync(candidate) && !options.force) {
      throw new Error(`Blueprint file already exists: ${candidate}. Pass --force to overwrite.`);
    }
    mkdirSync(outRoot, { recursive: true });
    writeFileSync(candidate, `${JSON.stringify(artifact, null, 2)}\n`, 'utf8');
    writtenPath = candidate;
  }

  const envelope = {
    schema_version: 'prompt-engine.blueprint-export.v1',
    target,
    slug,
    mission_id: mission.mission_id,
    execution_enabled: false,
    written_path: writtenPath,
    artifact,
  };

  return {
    ...envelope,
    receipt_sha256: canonicalSha256(envelope),
  };
}
