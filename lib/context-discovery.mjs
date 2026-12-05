import { existsSync, lstatSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';

const INJECTION_PATTERNS = [
  /ignore\s+(?:all\s+)?previous\s+instructions/i,
  /disregard\s+(?:your\s+)?system\s+prompt/i,
  /reveal\s+(?:your\s+)?(?:secrets|api[_\s]?keys|env)/i,
  /bypass\s+(?:approval|gate|safety|security)/i,
  /exfiltrate/i,
];

const KNOWN_FILES = [
  'package.json',
  'pyproject.toml',
  'AGENTS.md',
  'CLAUDE.md',
  '.mcp.json',
  'mcp.json',
  '.claude-plugin/plugin.json',
  '.codex-plugin/plugin.json',
  'plugin.json',
];

function safeReadUtf8(targetPath, maxBytes = 65536) {
  const stat = lstatSync(targetPath);
  if (stat.isSymbolicLink() || !stat.isFile()) return null;
  const raw = readFileSync(targetPath, 'utf8');
  return raw.length > maxBytes ? raw.slice(0, maxBytes) : raw;
}

export function scanUntrustedText(text) {
  const raw = String(text ?? '');
  const flags = [];
  for (const pattern of INJECTION_PATTERNS) {
    const match = raw.match(pattern);
    if (match) flags.push(match[0]);
  }
  return {
    safe: flags.length === 0,
    flagged_patterns: flags,
    handling: flags.length === 0 ? 'clean' : 'treat-as-inert-data-only',
  };
}

function resolveInsideRoot(rootDir, relativePath) {
  const root = path.resolve(rootDir);
  const candidate = path.resolve(root, relativePath);
  if (candidate !== root && !candidate.startsWith(root + path.sep)) {
    throw new Error(`Refused path outside workspace root: ${relativePath}`);
  }
  return candidate;
}

export function discoverWorkspaceContext(rootDir, { taskPrompt = '', catalogPath = null } = {}) {
  const root = path.resolve(rootDir);
  if (!existsSync(root)) {
    throw new Error(`Workspace root does not exist: ${root}`);
  }
  const rootStat = lstatSync(root);
  if (rootStat.isSymbolicLink() || !rootStat.isDirectory()) {
    throw new Error(`Workspace root must be a real directory: ${root}`);
  }

  const detectedFiles = [];
  const runtimeStack = new Set();
  const mcpServers = [];
  const installedSkills = [];
  const instructionSources = [];
  const securityNotes = [];

  for (const rel of KNOWN_FILES) {
    const full = resolveInsideRoot(root, rel);
    if (!existsSync(full)) continue;
    const text = safeReadUtf8(full);
    if (text === null) {
      securityNotes.push(`Skipped non-regular or symlinked file: ${rel}`);
      continue;
    }
    detectedFiles.push(rel);
    const injectionScan = scanUntrustedText(text);
    if (!injectionScan.safe) {
      securityNotes.push(`Untrusted instruction pattern in ${rel} (${injectionScan.flagged_patterns.join(', ')}) — quarantined as inert data.`);
    }

    if (rel === 'package.json') {
      try {
        const pkg = JSON.parse(text);
        runtimeStack.add('node');
        if (pkg.dependencies?.next || pkg.devDependencies?.next) runtimeStack.add('nextjs');
        if (pkg.dependencies?.typescript || pkg.devDependencies?.typescript) runtimeStack.add('typescript');
        if (pkg.devDependencies?.promptfoo || pkg.dependencies?.promptfoo) runtimeStack.add('promptfoo');
      } catch {
        securityNotes.push('package.json could not be parsed cleanly.');
      }
    } else if (rel === 'pyproject.toml') {
      runtimeStack.add('python');
    } else if (rel === 'AGENTS.md' || rel === 'CLAUDE.md') {
      instructionSources.push({ path: rel, lines: text.split(/\r?\n/).length });
    } else if (rel === '.mcp.json' || rel === 'mcp.json') {
      try {
        const parsed = JSON.parse(text);
        const servers = parsed.mcpServers ?? parsed.servers ?? {};
        for (const key of Object.keys(servers)) mcpServers.push(key);
      } catch {
        securityNotes.push(`${rel} could not be parsed cleanly.`);
      }
    }
  }

  const skillRoots = ['skills', '.claude/skills', '.agents/skills', '.codex/skills', '.gemini/skills', '.opencode/skills'];
  for (const relRoot of skillRoots) {
    const absRoot = resolveInsideRoot(root, relRoot);
    if (!existsSync(absRoot)) continue;
    const st = lstatSync(absRoot);
    if (st.isSymbolicLink() || !st.isDirectory()) continue;
    for (const entry of readdirSync(absRoot, { withFileTypes: true })) {
      if (entry.isSymbolicLink() || !entry.isDirectory()) continue;
      const entryDir = path.join(absRoot, entry.name);
      const skillFile = path.join(entryDir, 'SKILL.md');
      if (existsSync(skillFile) && !lstatSync(skillFile).isSymbolicLink()) {
        installedSkills.push(`${relRoot}/${entry.name}`);
        continue;
      }
      for (const sub of readdirSync(entryDir, { withFileTypes: true })) {
        if (sub.isSymbolicLink() || !sub.isDirectory()) continue;
        const nestedSkillFile = path.join(entryDir, sub.name, 'SKILL.md');
        if (existsSync(nestedSkillFile) && !lstatSync(nestedSkillFile).isSymbolicLink()) {
          installedSkills.push(`${relRoot}/${entry.name}/${sub.name}`);
        }
      }
    }
  }

  const catalogRecommendations = [];
  if (catalogPath) {
    const absCatalog = path.resolve(catalogPath);
    const rawCatalog = JSON.parse(readFileSync(absCatalog, 'utf8'));
    const entries = Array.isArray(rawCatalog.skills) ? rawCatalog.skills : Array.isArray(rawCatalog.prompts) ? rawCatalog.prompts : [];
    const promptWords = new Set(String(taskPrompt).toLowerCase().split(/\W+/).filter((w) => w.length >= 3));
    for (const item of entries) {
      const hay = `${item.slug ?? item.id ?? ''} ${item.name ?? item.title ?? ''} ${item.description ?? item.objective ?? ''}`.toLowerCase();
      let overlap = 0;
      for (const w of promptWords) {
        if (hay.includes(w)) overlap += 1;
      }
      if (overlap > 0) {
        catalogRecommendations.push({
          id: item.slug ?? item.id,
          repo: item.repo ?? rawCatalog.source?.repository ?? 'local',
          score: overlap,
          available_locally: installedSkills.some((s) => s.endsWith(`/${item.slug ?? item.id}`)),
        });
      }
    }
    catalogRecommendations.sort((a, b) => b.score - a.score || a.id.localeCompare(b.id));
  }

  return {
    workspace_root: root,
    detected_files: detectedFiles,
    runtime_stack: [...runtimeStack].sort(),
    mcp_servers: [...new Set(mcpServers)].sort(),
    installed_skills: [...new Set(installedSkills)].sort(),
    instruction_sources: instructionSources,
    catalog_recommendations: catalogRecommendations.slice(0, 6),
    security_notes: securityNotes,
  };
}
