import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { adaptMission, SUPPORTED_TARGETS } from './adapters.mjs';
import { auditPromptLibrary, runLocalBenchmark } from './benchmark.mjs';
import { discoverWorkspaceContext } from './context-discovery.mjs';
import { runWorkspaceDoctor } from './doctor.mjs';
import { BLUEPRINT_TARGETS, exportIntegrationBlueprint } from './integrations.mjs';
import { compileMission } from './lifecycle.mjs';
import { startStdioMcpServer } from './mcp-server.mjs';
import { appendHistory, createPromptPassport, readHistory } from './passport.mjs';
import { generateRepoMap, renderRepoMapMarkdown } from './repo-map.mjs';
import { exportWorkflowToSkill } from './skill-export.mjs';
import { buildSwarmPlan, renderSwarmPlanMarkdown } from './swarm-plan.mjs';
import { TASK_CLASS_IDS, TASK_CLASSES } from './task-classes.mjs';
import { applyExecutionReceipt, composeTaskPacket, prepareGithubIssueDryRun, readCatalog } from './task-packets.mjs';

const packageRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const VERSION = JSON.parse(readFileSync(path.join(packageRoot, 'package.json'), 'utf8')).version;

export const FLOWS = [
  { name: 'flow-design', trigger: 'design a prompt for X', sequence: 'architect -> lab-specialist -> red-team -> evaluator' },
  { name: 'flow-optimize', trigger: 'optimize this prompt, /po', sequence: 'optimizer -> lab-specialist -> evaluator' },
  { name: 'flow-evaluate', trigger: 'evaluate my prompt', sequence: 'evaluator -> red-team' },
  { name: 'flow-harvest', trigger: 'import from Fabric', sequence: 'harvester -> red-team -> librarian' },
  { name: 'flow-curate', trigger: 'rerank prompts in X category', sequence: 'librarian -> optimizer -> evaluator' },
  { name: 'flow-introspect', trigger: 'IFS session, journal with me', sequence: 'cartographer (solo)' },
  { name: 'flow-profile', trigger: 'profile me on Big Five', sequence: 'psychometrist -> cartographer' },
  { name: 'flow-knowledge-base', trigger: 'design prompts for RAG of X', sequence: 'architect -> librarian -> evaluator' },
];

const HELP = `prompt-engine ${VERSION}: intelligence lifecycle compiler, 13-agent team, and cross-platform prompt adapter.

Usage
  prompt-engine agents [--json]                     list the agents
  prompt-engine flows [--json]                      list the 8 flows and the agents they chain
  prompt-engine classes [--json]                    list the 10 task classes and optimization strategies
  prompt-engine discover [--workspace <dir>] [--prompt <text>] [--catalog <file>] [--json]
                                                    inspect local workspace stack, skills, and MCP config
  prompt-engine doctor [--workspace <dir>] [--json]
                                                    audit AGENTS/CLAUDE length, MCP hygiene, and SKILL.md compliance
  prompt-engine benchmark [--json]
                                                    run deterministic 10-class + fail-closed security local benchmark
  prompt-engine audit-library --dir <dir> [--limit <n>] [--json]
                                                    audit prompt-library pattern.md directories for contracts and safety
  prompt-engine repo-map [--workspace <dir>] [--format <json|md>] [--out <file>] [--json]
                                                    generate read-only REPO_ATLAS map for agents & humans
  prompt-engine export-blueprint --prompt <text> --target <composio|n8n|cloudflare|vercel|github-actions> [--slug <name>] [--out <dir>] [--json]
                                                    compile mission into fail-closed frontier integration blueprint
  prompt-engine swarm-plan --prompt <text> [--repos <a,b>] [--maker <name>] [--checker <name>] [--out <file>] [--json]
                                                    compile fail-closed Maker != Checker multi-repo lane plan
  prompt-engine mcp                                 start zero-dep JSON-RPC 2.0 STDIO MCP server (6 local tools)
  prompt-engine compile --prompt <text> [--task-class <id>] [--strategy <id>] [--workspace <dir>] [--visibility <public|private>] [--json]
                                                    compile through the 8-stage intelligence lifecycle + passport
  prompt-engine adapt --prompt <text> --target <chatgpt|claude|gemini|codex|opencode|hermes> [--task-class <id>] [--workspace <dir>] [--visibility <public|private>] [--destination-visibility <public|private>] [--json]
                                                    compile and adapt for a specific host runtime
  prompt-engine passport --prompt <text> [--task-class <id>] [--history <jsonl>] [--parent <sha256>] [--note <text>] [--json]
                                                    issue a SHA-256 Prompt Passport and optionally append version history
  prompt-engine export-skill --prompt <text> --slug <kebab-name> --out <dir> [--task-class <id>] [--force] [--json]
                                                    distill a compiled workflow into a portable SKILL.md package
  prompt-engine install [--target <dir>] [--dry-run] [--force] [--json]
                                                    copy the agents into Claude Code (default ~/.claude/agents)
  prompt-engine compose --catalog <local.json> --id <stable-id> [--json]
  prompt-engine compose --catalog <local.json> --id <stable-id> --dry-run
    --destination <github-issue:owner/repo> --destination-visibility <public|private>
    [--approved-private-destination <github-issue:owner/repo>] [--receipt <returned.json>] [--json]
                                                    compose locally or prepare an issue payload; never dispatch
  prompt-engine --version

install never overwrites an agent you edited: any conflict stops the install unless --force.

Exit codes: 0 ok · 1 usage error or install conflict.
--json prints exactly one JSON document on stdout; messages go to stderr.`;

const COMMANDS = {
  agents: 1,
  flows: 1,
  classes: 1,
  install: 1,
  compose: 1,
  discover: 1,
  doctor: 1,
  benchmark: 1,
  'audit-library': 1,
  'repo-map': 1,
  'export-blueprint': 1,
  'swarm-plan': 1,
  mcp: 1,
  compile: 1,
  adapt: 1,
  passport: 1,
  'export-skill': 1,
};

const VALUE_FLAGS = new Set([
  '--target',
  '--catalog',
  '--id',
  '--destination',
  '--destination-visibility',
  '--approved-private-destination',
  '--receipt',
  '--prompt',
  '--task-class',
  '--strategy',
  '--workspace',
  '--visibility',
  '--history',
  '--parent',
  '--note',
  '--slug',
  '--out',
  '--dir',
  '--limit',
  '--format',
  '--repos',
  '--maker',
  '--checker',
]);
const BOOLEAN_FLAGS = new Set(['--json', '--dry-run', '--force', '--help', '-h', '--version']);

const ALLOWED_VALUE_FLAGS = {
  agents: new Set(),
  flows: new Set(),
  classes: new Set(),
  install: new Set(['--target']),
  compose: new Set(['--catalog', '--id', '--destination', '--destination-visibility', '--approved-private-destination', '--receipt']),
  discover: new Set(['--workspace', '--prompt', '--catalog']),
  doctor: new Set(['--workspace']),
  benchmark: new Set(),
  'audit-library': new Set(['--dir', '--limit']),
  'repo-map': new Set(['--workspace', '--format', '--out']),
  'export-blueprint': new Set(['--prompt', '--target', '--task-class', '--strategy', '--workspace', '--visibility', '--destination-visibility', '--slug', '--out']),
  'swarm-plan': new Set(['--prompt', '--repos', '--maker', '--checker', '--out']),
  mcp: new Set(),
  compile: new Set(['--prompt', '--task-class', '--strategy', '--workspace', '--catalog', '--visibility']),
  adapt: new Set(['--prompt', '--target', '--task-class', '--strategy', '--workspace', '--catalog', '--visibility', '--destination-visibility']),
  passport: new Set(['--prompt', '--task-class', '--strategy', '--workspace', '--visibility', '--history', '--parent', '--note']),
  'export-skill': new Set(['--prompt', '--task-class', '--strategy', '--workspace', '--visibility', '--slug', '--out']),
};

function parseArgs(argv) {
  const args = { positional: [], flags: new Set(), values: {} };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (VALUE_FLAGS.has(arg)) {
      const value = argv[i + 1];
      if (!value || value.startsWith('-')) args.problem ??= `${arg} needs a value.`;
      else {
        if (Object.hasOwn(args.values, arg)) args.problem ??= `Repeated option: ${arg}.`;
        args.values[arg] = value;
        i += 1;
      }
    } else if (BOOLEAN_FLAGS.has(arg)) args.flags.add(arg);
    else if (arg.startsWith('-')) args.problem ??= `Unknown option: ${arg}.`;
    else args.positional.push(arg);
  }
  return args;
}

function frontmatter(text) {
  const match = /^---\r?\n([\s\S]*?)\r?\n---/.exec(text);
  const fields = {};
  for (const line of match ? match[1].split(/\r?\n/) : []) {
    const colon = line.indexOf(':');
    if (colon > 0) fields[line.slice(0, colon).trim()] = line.slice(colon + 1).trim();
  }
  return fields;
}

export function listAgents(agentsDir) {
  return readdirSync(agentsDir)
    .filter((file) => file.endsWith('.md') && file !== 'README.md')
    .sort()
    .map((file) => {
      const fields = frontmatter(readFileSync(path.join(agentsDir, file), 'utf8'));
      return { name: fields.name ?? file.replace(/\.md$/, ''), description: fields.description ?? '', tools: fields.tools ?? '', file };
    });
}

export function planInstall(agentsDir, target, force) {
  const plan = { target, toInstall: [], unchanged: [], conflicts: [] };
  for (const { file } of listAgents(agentsDir)) {
    const destination = path.join(target, file);
    if (!existsSync(destination)) plan.toInstall.push(file);
    else if (readFileSync(destination, 'utf8') === readFileSync(path.join(agentsDir, file), 'utf8')) plan.unchanged.push(file);
    else if (force) plan.toInstall.push(file);
    else plan.conflicts.push(file);
  }
  return plan;
}

export async function run(argv, io, { agentsDir = path.join(packageRoot, 'agents'), home = homedir() } = {}) {
  const args = parseArgs(argv);
  const json = args.flags.has('--json');
  const print = (value, message) => {
    if (json) io.stdout(JSON.stringify(value, null, 2));
    else if (message) io.stdout(message);
  };
  const fail = (error) => {
    if (json) io.stdout(JSON.stringify({ error, exitCode: 1 }));
    io.stderr(error);
    return 1;
  };

  if (args.flags.has('--version')) { io.stdout(VERSION); return 0; }
  const [command] = args.positional;
  if (args.flags.has('--help') || args.flags.has('-h') || command === undefined || command === 'help') {
    io.stdout(json ? JSON.stringify({ help: HELP }) : HELP);
    return 0;
  }
  if (args.problem) return fail(`${args.problem} Run prompt-engine --help.`);
  if (!Object.hasOwn(COMMANDS, command)) return fail(`Unknown command: ${command}. Run prompt-engine --help.`);
  if (args.positional.length > COMMANDS[command]) return fail(`Unexpected argument: ${args.positional[COMMANDS[command]]}.`);

  const allowedFlags = ALLOWED_VALUE_FLAGS[command];
  for (const flag of Object.keys(args.values)) {
    if (!allowedFlags.has(flag)) {
      return fail(`Option ${flag} is not valid for command ${command}.`);
    }
  }

  if (command === 'agents') {
    const agents = listAgents(agentsDir);
    print({ agents }, agents.map((agent) => `  ${agent.name}`).join('\n'));
    return 0;
  }

  if (command === 'flows') {
    print({ flows: FLOWS }, FLOWS.map((flow) => `  ${flow.name.padEnd(22)} ${flow.sequence}\n  ${''.padEnd(22)} trigger: "${flow.trigger}"`).join('\n'));
    return 0;
  }

  if (command === 'classes') {
    const classes = TASK_CLASS_IDS.map((id) => {
      const c = TASK_CLASSES[id];
      return { id: c.id, label: c.label, default_strategy: c.default_strategy, recommended_model_tier: c.recommended_model_tier, recommended_skills: c.recommended_skills };
    });
    print({ classes }, classes.map((c) => `  ${c.id.padEnd(28)} strategy=${c.default_strategy.padEnd(10)} tier=${c.recommended_model_tier}`).join('\n'));
    return 0;
  }

  if (command === 'discover') {
    try {
      const ws = args.values['--workspace'] ?? process.cwd();
      const discovered = discoverWorkspaceContext(ws, {
        taskPrompt: args.values['--prompt'] ?? '',
        catalogPath: args.values['--catalog'] ?? null,
      });
      print(discovered, `Workspace: ${discovered.workspace_root}\nStack: ${discovered.runtime_stack.join(', ') || 'none detected'}\nSkills: ${discovered.installed_skills.join(', ') || 'none'}\nMCP servers: ${discovered.mcp_servers.join(', ') || 'none'}`);
      return 0;
    } catch (error) { return fail(error.message); }
  }

  if (command === 'doctor') {
    try {
      const report = runWorkspaceDoctor(args.values['--workspace'] ?? process.cwd());
      const text = [
        `Doctor Status: ${report.status.toUpperCase()} (${report.workspace})`,
        `Instructions: ${report.summary.instructions_checked} | MCP configs: ${report.summary.mcp_configs_checked} | Skills: ${report.summary.skills_checked}`,
        `Errors: ${report.summary.errors} | Warnings: ${report.summary.warnings}`,
        ...report.issues.map((i) => `- [${i.severity.toUpperCase()}] ${i.target}: ${i.message}`),
      ].join('\n');
      print(report, text);
      return report.status === 'fail' ? 1 : 0;
    } catch (error) { return fail(error.message); }
  }

  if (command === 'benchmark') {
    try {
      const bench = runLocalBenchmark();
      const text = [
        `Benchmark Status: ${bench.status.toUpperCase()}`,
        `Cases: ${bench.passed_cases}/${bench.total_cases} passed | Local compile cost: $${bench.total_local_compile_cost_usd}`,
        `Receipt SHA-256: ${bench.receipt_sha256}`,
      ].join('\n');
      print(bench, text);
      return bench.status === 'pass' ? 0 : 1;
    } catch (error) { return fail(error.message); }
  }

  if (command === 'audit-library') {
    try {
      const dir = args.values['--dir'];
      if (!dir) throw new Error('audit-library requires --dir <path-to-prompt-library>.');
      const limit = args.values['--limit'] !== undefined ? Number(args.values['--limit']) : 25;
      const audit = auditPromptLibrary(dir, { limit });
      const text = [
        `Prompt Library Audit: ${audit.audited_count}/${audit.total_discovered} audited (${audit.passed} pass, ${audit.flagged} flagged)`,
        `Average body tokens: ${audit.average_body_tokens} | Receipt SHA-256: ${audit.receipt_sha256}`,
      ].join('\n');
      print(audit, text);
      return 0;
    } catch (error) { return fail(error.message); }
  }

  if (command === 'repo-map') {
    try {
      const repoMap = generateRepoMap(args.values['--workspace'] ?? process.cwd());
      const markdown = renderRepoMapMarkdown(repoMap);
      if (args.values['--out']) {
        const outFile = path.resolve(args.values['--out']);
        mkdirSync(path.dirname(outFile), { recursive: true });
        writeFileSync(outFile, `${args.values['--format'] === 'json' ? JSON.stringify(repoMap, null, 2) : markdown}\n`, 'utf8');
      }
      print(repoMap, args.values['--format'] === 'json' ? JSON.stringify(repoMap, null, 2) : markdown);
      return 0;
    } catch (error) { return fail(error.message); }
  }

  if (command === 'swarm-plan') {
    try {
      const reposArg = args.values['--repos']
        ? args.values['--repos'].split(',').map((s) => s.trim()).filter(Boolean)
        : undefined;
      const plan = buildSwarmPlan(args.values['--prompt'], {
        repos: reposArg,
        makerHarness: args.values['--maker'],
        checkerHarness: args.values['--checker'],
      });
      const md = renderSwarmPlanMarkdown(plan);
      if (args.values['--out']) {
        const outFile = path.resolve(args.values['--out']);
        mkdirSync(path.dirname(outFile), { recursive: true });
        writeFileSync(outFile, `${md}\n`, 'utf8');
      }
      print(plan, md);
      return 0;
    } catch (error) { return fail(error.message); }
  }

  if (command === 'mcp') {
    const rl = startStdioMcpServer();
    await new Promise((resolve) => rl.on('close', resolve));
    return 0;
  }

  if (command === 'compile' || command === 'adapt' || command === 'passport' || command === 'export-skill' || command === 'export-blueprint') {
    try {
      const promptText = args.values['--prompt'];
      if (!promptText) throw new Error(`${command} requires --prompt.`);
      const context = args.values['--workspace']
        ? discoverWorkspaceContext(args.values['--workspace'], {
            taskPrompt: promptText,
            catalogPath: args.values['--catalog'] ?? null,
          })
        : undefined;
      const mission = compileMission(promptText, {
        taskClass: args.values['--task-class'] ?? null,
        strategy: args.values['--strategy'] ?? null,
        visibility: args.values['--visibility'] ?? 'public',
        context,
      });
      const passport = createPromptPassport(mission, {
        parentSha256: args.values['--parent'] ?? null,
      });

      if (command === 'compile') {
        print({ mission, passport }, mission.lifecycle.stage_4_prompt_compilation.compiled_prompt);
        return 0;
      }

      if (command === 'adapt') {
        const target = args.values['--target'];
        if (!target) throw new Error(`adapt requires --target (${SUPPORTED_TARGETS.join(', ')}).`);
        const adapted = adaptMission(mission, target, {
          destinationVisibility: args.values['--destination-visibility'],
        });
        print({ mission_id: mission.mission_id, passport_id: passport.passport_id, adapted }, adapted.adapted_prompt);
        return 0;
      }

      if (command === 'passport') {
        let historyEntry = null;
        let historyCount = null;
        if (args.values['--history']) {
          historyEntry = appendHistory(args.values['--history'], passport, args.values['--note'] ?? '');
          historyCount = readHistory(args.values['--history']).length;
        }
        print({ passport, history_entry: historyEntry, history_count: historyCount },
          `Passport: ${passport.passport_id}\nSHA-256: ${passport.content_sha256}\nClass: ${passport.task_class} (${passport.strategy})\nStatus: ${passport.evaluation_status}`
        );
        return 0;
      }

      if (command === 'export-blueprint') {
        const target = args.values['--target'];
        if (!target) throw new Error(`export-blueprint requires --target (${BLUEPRINT_TARGETS.join(', ')}).`);
        const exportedBp = exportIntegrationBlueprint(mission, target, {
          slug: args.values['--slug'],
          outDir: args.values['--out'],
          force: args.flags.has('--force'),
          destinationVisibility: args.values['--destination-visibility'],
        });
        print(
          { passport_id: passport.passport_id, ...exportedBp },
          JSON.stringify(exportedBp.artifact, null, 2),
        );
        return 0;
      }

      const slug = args.values['--slug'];
      const outDir = args.values['--out'];
      if (!slug || !outDir) throw new Error('export-skill requires --slug and --out.');
      const exported = exportWorkflowToSkill(mission, passport, outDir, {
        slug,
        force: args.flags.has('--force'),
      });
      print({ passport_id: passport.passport_id, exported }, `Exported skill ${exported.slug} -> ${exported.skill_dir}`);
      return 0;
    } catch (error) { return fail(error.message); }
  }

  if (command === 'compose') {
    try {
      if (args.values['--target'] || args.flags.has('--force')) throw new Error('compose does not accept --target or --force.');
      if (!args.values['--catalog'] || !args.values['--id']) throw new Error('compose requires --catalog and --id.');
      const destination = args.values['--destination'];
      if (destination && !args.flags.has('--dry-run')) throw new Error('Only dry-run destination preparation is supported; add --dry-run.');
      if (!destination && (args.flags.has('--dry-run') || args.values['--destination-visibility'] || args.values['--approved-private-destination'])) throw new Error('Destination options require an exact --destination and --dry-run.');
      let packet = composeTaskPacket(readCatalog(args.values['--catalog']), args.values['--id']);
      if (args.values['--receipt']) {
        let returnedReceipt;
        try { returnedReceipt = JSON.parse(readFileSync(args.values['--receipt'], 'utf8')); }
        catch { throw new Error('Receipt could not be read as JSON.'); }
        packet = applyExecutionReceipt(packet, returnedReceipt);
      }
      if (destination) {
        if (!destination.startsWith('github-issue:')) throw new Error('Only github-issue:owner/repo destinations are supported.');
        const manifest = prepareGithubIssueDryRun(packet, { repository: destination.slice('github-issue:'.length), visibility: args.values['--destination-visibility'] }, args.values['--approved-private-destination']);
        print(manifest, `# Issue payload dry-run\n\nDestination: ${manifest.destination.address}\nVisibility: ${manifest.destination.visibility}\nDispatch performed: false\nWorker started by this command: false\nCurrent execution state: ${manifest.execution.state}\n\n${manifest.payload.title}\n\n${manifest.payload.body}`);
      } else print(packet, packet.brief_markdown);
      return 0;
    } catch (error) { return fail(error.message); }
  }

  const target = path.resolve(args.values['--target'] ?? path.join(home, '.claude', 'agents'));
  const plan = planInstall(agentsDir, target, args.flags.has('--force'));
  if (plan.conflicts.length > 0) {
    print({ target, installed: [], unchanged: plan.unchanged, conflicts: plan.conflicts }, '');
    io.stderr(`Not installed: ${plan.conflicts.length} agent(s) in ${target} differ from this version (${plan.conflicts.join(', ')}). Re-run with --force to overwrite them.`);
    return 1;
  }
  if (args.flags.has('--dry-run')) {
    print({ target, planned: plan.toInstall, unchanged: plan.unchanged, conflicts: [] }, `Would install ${plan.toInstall.length} agent(s) into ${target}; ${plan.unchanged.length} already current.`);
    return 0;
  }
  mkdirSync(target, { recursive: true });
  for (const file of plan.toInstall) copyFileSync(path.join(agentsDir, file), path.join(target, file));
  print({ target, installed: plan.toInstall, unchanged: plan.unchanged, conflicts: [] }, `Installed ${plan.toInstall.length} agent(s) into ${target}; ${plan.unchanged.length} already current. Restart Claude Code to load them.`);
  return 0;
}
