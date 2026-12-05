import { existsSync, lstatSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { discoverWorkspaceContext } from './context-discovery.mjs';
import { estimateTokens } from './lifecycle.mjs';
import { canonicalSha256 } from './passport.mjs';

const ROLE_HINTS = Object.freeze({
  app: 'Next.js App Router web surface and API handlers',
  src: 'Primary application source code',
  lib: 'Reusable core runtime modules',
  bin: 'CLI executable entrypoints',
  scripts: 'Automation, sync, and verification scripts',
  tests: 'Automated regression test suites',
  test: 'Automated unit & integration tests',
  skills: 'Portable SKILL.md agent capability packages',
  docs: 'Architecture specs, quickstarts, and receipts',
  ops: 'Operational plans, blueprints, and ledgers',
  templates: 'Reusable scaffolding and workflow templates',
  cloudflare: 'Cloudflare Workers / edge services',
  workers: 'Edge worker runtimes',
  schemas: 'JSON Schemas validating contracts',
  registry: 'Canonical estate/portfolio metadata YAML',
});

function readPackageSummary(root) {
  const pkgPath = path.join(root, 'package.json');
  if (!existsSync(pkgPath) || lstatSync(pkgPath).isSymbolicLink()) return null;
  try {
    const pkg = JSON.parse(readFileSync(pkgPath, 'utf8'));
    return {
      name: pkg.name ?? null,
      version: pkg.version ?? null,
      scripts: Object.keys(pkg.scripts ?? {}),
      bin: pkg.bin ?? null,
    };
  } catch {
    return null;
  }
}

function inspectTopDirectories(root) {
  return readdirSync(root, { withFileTypes: true })
    .filter((d) => d.isDirectory() && !d.isSymbolicLink() && !['node_modules', '.git', '.next', 'dist', 'coverage'].includes(d.name))
    .map((d) => ({
      name: d.name,
      role: ROLE_HINTS[d.name] ?? 'Project directory',
    }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

function inspectDocsAndWorkflows(root) {
  const docs = [];
  for (const rel of ['AGENTS.md', 'CLAUDE.md', 'README.md']) {
    const full = path.join(root, rel);
    if (!existsSync(full) || lstatSync(full).isSymbolicLink()) continue;
    const raw = readFileSync(full, 'utf8');
    docs.push({
      file: rel,
      lines: raw.split(/\r?\n/).length,
      estimated_tokens: estimateTokens(raw),
    });
  }

  const wfDir = path.join(root, '.github', 'workflows');
  let workflows = [];
  if (existsSync(wfDir) && !lstatSync(wfDir).isSymbolicLink()) {
    workflows = readdirSync(wfDir, { withFileTypes: true })
      .filter((f) => f.isFile() && /\.(?:ya?ml)$/i.test(f.name))
      .map((f) => f.name)
      .sort((a, b) => a.localeCompare(b));
  }
  return { docs, workflows };
}

/**
 * Generate a read-only structural Atlas of a repository for both autonomous agents and human engineers.
 */
export function generateRepoMap(workspaceDir = process.cwd()) {
  const root = path.resolve(workspaceDir);
  if (!existsSync(root)) {
    throw new Error(`Workspace directory does not exist: ${root}`);
  }
  const context = discoverWorkspaceContext(root);
  const pkg = readPackageSummary(root);
  const directories = inspectTopDirectories(root);
  const { docs, workflows } = inspectDocsAndWorkflows(root);

  const verificationCommands = [];
  if (pkg?.scripts.includes('test')) verificationCommands.push('npm test');
  if (pkg?.scripts.includes('typecheck')) verificationCommands.push('npm run typecheck');
  if (pkg?.scripts.includes('lint')) verificationCommands.push('npm run lint');
  if (pkg?.scripts.includes('build')) verificationCommands.push('npm run build');

  const map = {
    schema_version: 'prompt-engine.repo-map.v1',
    workspace_root: root,
    package: pkg,
    runtime_stack: context.runtime_stack,
    directories,
    instruction_docs: docs,
    github_workflows: workflows,
    mcp_servers: context.mcp_servers,
    installed_skills: context.installed_skills,
    recommended_verification_commands: verificationCommands,
  };

  return {
    ...map,
    receipt_sha256: canonicalSha256(map),
  };
}

/**
 * Render a concise markdown REPO_ATLAS.md brief optimized for Turn-0 agent and human orientation.
 */
export function renderRepoMapMarkdown(repoMap) {
  const title = repoMap.package?.name ?? path.basename(repoMap.workspace_root);
  const lines = [
    `# Repository Atlas: ${title}`,
    '',
    `- **Stack:** ${repoMap.runtime_stack.join(', ') || 'unclassified'}`,
    `- **Package Version:** ${repoMap.package?.version ?? 'none'}`,
    `- **Skills Detected:** ${repoMap.installed_skills.length}`,
    `- **MCP Servers Detected:** ${repoMap.mcp_servers.length}`,
    `- **Receipt SHA-256:** \`${repoMap.receipt_sha256}\``,
    '',
    '## Directory Architecture',
    '| Directory | Role |',
    '|---|---|',
    ...(repoMap.directories.length > 0
      ? repoMap.directories.map((d) => `| \`${d.name}/\` | ${d.role} |`)
      : ['| `.` | Flat workspace |']),
    '',
    '## Instruction & Entry Docs',
    ...(repoMap.instruction_docs.length > 0
      ? repoMap.instruction_docs.map((d) => `- \`${d.file}\`: ${d.lines} lines (~${d.estimated_tokens} tokens)`)
      : ['- None detected']),
    '',
    '## CI Workflows & Verification Commands',
    ...(repoMap.github_workflows.length > 0
      ? repoMap.github_workflows.map((w) => `- Workflow: \`.github/workflows/${w}\``)
      : ['- No `.github/workflows/*.yml` files detected']),
    ...(repoMap.recommended_verification_commands.length > 0
      ? repoMap.recommended_verification_commands.map((cmd) => `- Run: \`${cmd}\``)
      : []),
    '',
  ];
  return lines.join('\n');
}
