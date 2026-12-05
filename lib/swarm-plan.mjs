import { scanUntrustedText } from './context-discovery.mjs';
import { canonicalSha256 } from './passport.mjs';

const DEFAULT_REPOS = ['skills', 'prompt-engine', 'agentic-ops', 'starlight-intelligence-web'];

const REPO_DEFAULTS = Object.freeze({
  skills: {
    paths: 'skills/**,quality/**,SKILLS-SCORECARD.json',
    verify: 'node scripts/validate-skills.mjs && node scripts/skill-scorecard.mjs --check && node --test',
  },
  'prompt-engine': {
    paths: 'bin/**,lib/**,test/**,docs/**,README.md,package.json',
    verify: 'node --test test/*.test.mjs && node scripts/verify-plugin.mjs',
  },
  'agentic-ops': {
    paths: 'apps/frontier-studio/**,ops/**,scripts/**,docs/architecture/**',
    verify: 'node scripts/sync-evolution-plan.mjs --check && python registry/scripts/validate_registry.py',
  },
  'starlight-intelligence-web': {
    paths: 'app/architect-suite/**,data/intelligence-registry.v1.json,lib/intelligence-registry.ts,schemas/**',
    verify: 'node --test scripts/tests/intelligence-registry.test.mjs && pnpm typecheck && pnpm build',
  },
});

function slugifyScope(text) {
  return String(text ?? 'mission')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 36) || 'mission';
}

/**
 * Compile a fail-closed, Maker != Checker multi-repository swarm execution plan without mutating git or files.
 */
export function buildSwarmPlan(objective, options = {}) {
  const trimmed = String(objective ?? '').trim();
  if (!trimmed) {
    throw new Error('swarm-plan requires a non-empty --prompt objective.');
  }

  const scan = scanUntrustedText(trimmed);
  if (!scan.safe) {
    throw new Error(`Refused swarm-plan due to flagged instruction-injection patterns: ${scan.flagged_patterns.join(', ')}.`);
  }

  const makerHarness = String(options.makerHarness ?? 'antigravity').trim().toLowerCase();
  const checkerHarness = String(options.checkerHarness ?? 'codex').trim().toLowerCase();
  if (!makerHarness || !checkerHarness) {
    throw new Error('Both makerHarness and checkerHarness must be non-empty harness names.');
  }
  if (makerHarness === checkerHarness) {
    throw new Error(`Maker != Checker invariant violated: maker ("${makerHarness}") cannot match checker ("${checkerHarness}").`);
  }

  const rawRepos = Array.isArray(options.repos) && options.repos.length > 0
    ? options.repos
    : DEFAULT_REPOS;
  const repos = [...new Set(rawRepos.map((r) => String(r).trim()).filter(Boolean))];
  if (repos.length === 0) {
    throw new Error('swarm-plan requires at least one target repository.');
  }

  const scopeSlug = slugifyScope(trimmed);
  const branchName = `agent/${makerHarness}/${scopeSlug}`;

  const lanes = repos.map((repo) => {
    const defaults = REPO_DEFAULTS[repo] ?? {
      paths: 'src/**,tests/**,docs/**',
      verify: 'npm test',
    };
    return {
      repo,
      owner_harness: makerHarness,
      checker_harness: checkerHarness,
      branch_name: branchName,
      allowed_paths: defaults.paths,
      lane_claim_cmd: `node C:/Users/frank/starlight/tools/lane.mjs claim --agent ${makerHarness} --repo ${repo} --scope ${JSON.stringify(trimmed.slice(0, 80))} --paths ${JSON.stringify(defaults.paths)}`,
      lane_release_cmd: `node C:/Users/frank/starlight/tools/lane.mjs release --id <lane-id>`,
      starlight_ops_adopt_note: 'Run starlight-ops claim --adopt with exact relative file paths before git commit.',
      verification_hint: defaults.verify,
    };
  });

  const plan = {
    schema_version: 'prompt-engine.swarm-plan.v1',
    objective: trimmed,
    maker_harness: makerHarness,
    checker_harness: checkerHarness,
    execution_enabled: false,
    lanes,
    gates: {
      maker_ne_checker: true,
      never_push_to_main: true,
      human_gates: ['spend_or_billing', 'pricing_changes', 'credentials', 'production_deploy', 'github_merge'],
      pr_gate_commands: repos.map(
        (repo) => `node C:/Users/frank/starlight/tools/pr-gate.mjs signoff --repo frankxai/${repo} --pr <number> --verdict pass --reason "verified on exact head SHA"`,
      ),
    },
    token_economics: {
      local_plan_cost_usd: 0,
      live_execution_cost_usd: null,
    },
  };

  return {
    ...plan,
    receipt_sha256: canonicalSha256(plan),
  };
}

/**
 * Render a concise markdown multi-repo execution brief for agent coordination and human oversight.
 */
export function renderSwarmPlanMarkdown(plan) {
  const lines = [
    `# Multi-Repo Swarm Execution Plan`,
    '',
    `- **Objective:** ${plan.objective}`,
    `- **Maker Harness:** \`${plan.maker_harness}\``,
    `- **Independent Checker Harness:** \`${plan.checker_harness}\` (Maker != Checker enforced)`,
    `- **Local Plan Spend:** $${plan.token_economics.local_plan_cost_usd}`,
    `- **Receipt SHA-256:** \`${plan.receipt_sha256}\``,
    '',
    '## Exclusive Repository Lanes',
    '| Repo | Branch | Allowed Paths | Verification Command |',
    '|---|---|---|---|',
    ...plan.lanes.map(
      (l) => `| \`${l.repo}\` | \`${l.branch_name}\` | \`${l.allowed_paths}\` | \`${l.verification_hint}\` |`,
    ),
    '',
    '## Independent Checker Gates',
    ...plan.gates.pr_gate_commands.map((c) => `- \`${c}\``),
    '',
  ];
  return lines.join('\n');
}
