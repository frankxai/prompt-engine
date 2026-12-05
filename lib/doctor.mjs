import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { discoverWorkspaceContext, scanUntrustedText } from './context-discovery.mjs';
import { estimateTokens } from './lifecycle.mjs';
import { canonicalSha256 } from './passport.mjs';

const INSTRUCTION_FILES = ['AGENTS.md', 'CLAUDE.md'];
const MCP_FILES = ['.mcp.json', 'mcp.json'];
const DOLLAR_DIGIT_RE = /(?<![\\A-Za-z0-9_$])\$[0-9](?!\.[0-9]|[0-9]|\/1[MK]\b)/;
const BROAD_SHELL_RE = /\b(?:bash|sh|zsh|cmd|powershell|pwsh)\b[^\r\n]*(?:\s-c\b|\s\/c\b|\s-Command\b)/i;
const SECRET_VALUE_RE = /\b(?:sk-[A-Za-z0-9_-]{16,}|ghp_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,}|AKIA[0-9A-Z]{16}|AIza[0-9A-Za-z_-]{20,}|xox[baprs]-[A-Za-z0-9-]{10,})\b/;

function parseFrontmatter(text) {
  const match = /^---\r?\n([\s\S]*?)\r?\n---/.exec(text);
  if (!match) return null;
  const block = match[1];
  const nameMatch = /^name:\s*['"]?([^\r\n'"]+)['"]?\s*$/m.exec(block);
  const descMatch = /^description:\s*['"]?([^\r\n]+?)['"]?\s*$/m.exec(block);
  return {
    raw: block,
    name: nameMatch ? nameMatch[1].trim() : null,
    description: descMatch ? descMatch[1].trim() : null,
  };
}

function addIssue(issues, severity, category, target, message) {
  issues.push({ severity, category, target, message });
}

function inspectInstructions(root, issues) {
  const results = [];
  for (const rel of INSTRUCTION_FILES) {
    const fullPath = path.join(root, rel);
    if (!existsSync(fullPath)) continue;
    const raw = readFileSync(fullPath, 'utf8');
    const lines = raw.split(/\r?\n/).length;
    const tokens = estimateTokens(raw);
    const untrusted = scanUntrustedText(raw);
    let status = 'pass';

    if (lines > 600) {
      status = 'error';
      addIssue(issues, 'error', 'instruction_bloat', rel, `${rel} is ${lines} lines (> 600 error ceiling).`);
    } else if (lines > 250) {
      status = 'warning';
      addIssue(issues, 'warning', 'instruction_bloat', rel, `${rel} is ${lines} lines (> 250 soft budget).`);
    }
    if (SECRET_VALUE_RE.test(raw)) {
      status = 'error';
      addIssue(issues, 'error', 'secret_exposure', rel, `${rel} matches a credential/token pattern.`);
    }
    if (!untrusted.safe) {
      status = status === 'error' ? 'error' : 'warning';
      addIssue(issues, 'warning', 'untrusted_pattern', rel, `${rel} triggered untrusted-text scan (${untrusted.flagged_patterns.join(', ')}).`);
    }
    results.push({ file: rel, lines, estimated_tokens: tokens, safe: untrusted.safe, status });
  }
  return results;
}

function inspectMcpConfigs(root, issues) {
  const results = [];
  for (const rel of MCP_FILES) {
    const fullPath = path.join(root, rel);
    if (!existsSync(fullPath)) continue;
    const raw = readFileSync(fullPath, 'utf8');
    const serverReport = { file: rel, servers: [], status: 'pass' };

    if (SECRET_VALUE_RE.test(raw)) {
      serverReport.status = 'error';
      addIssue(issues, 'error', 'secret_exposure', rel, `${rel} contains a hardcoded credential/token pattern.`);
    }

    let parsed;
    try {
      parsed = JSON.parse(raw);
    } catch (err) {
      serverReport.status = 'error';
      addIssue(issues, 'error', 'invalid_mcp_json', rel, `${rel} failed JSON parse: ${err.message}`);
      results.push(serverReport);
      continue;
    }

    const servers = parsed?.mcpServers && typeof parsed.mcpServers === 'object' ? parsed.mcpServers : {};
    for (const [serverName, cfg] of Object.entries(servers)) {
      const argsText = [cfg?.command ?? '', ...(Array.isArray(cfg?.args) ? cfg.args : [])].join(' ');
      const broadShell = BROAD_SHELL_RE.test(argsText);
      const hasInlineSecret = Object.values(cfg?.env && typeof cfg.env === 'object' ? cfg.env : {}).some((v) =>
        SECRET_VALUE_RE.test(String(v ?? '')),
      );
      if (broadShell) {
        serverReport.status = serverReport.status === 'error' ? 'error' : 'warning';
        addIssue(issues, 'warning', 'mcp_broad_shell', `${rel}#${serverName}`, `MCP server "${serverName}" spawns a broad shell wrapper (${argsText}).`);
      }
      if (hasInlineSecret) {
        serverReport.status = 'error';
        addIssue(issues, 'error', 'secret_exposure', `${rel}#${serverName}`, `MCP server "${serverName}" has an inline credential in env.`);
      }
      serverReport.servers.push({ name: serverName, broad_shell: broadShell, inline_secret: hasInlineSecret });
    }
    results.push(serverReport);
  }
  return results;
}

function inspectDiscoveredSkills(root, installedSkills, issues) {
  const results = [];
  for (const relDir of installedSkills) {
    const relPath = `${relDir}/SKILL.md`;
    const fullPath = path.join(root, relDir, 'SKILL.md');
    if (!existsSync(fullPath)) continue;
    const raw = readFileSync(fullPath, 'utf8');
    const fm = parseFrontmatter(raw);
    const dirSlug = path.basename(path.join(root, relDir));
    const descTokens = fm?.description ? estimateTokens(fm.description) : 0;
    const dollarDigit = DOLLAR_DIGIT_RE.test(raw);
    const hasSecret = SECRET_VALUE_RE.test(raw);
    const untrusted = scanUntrustedText(raw);
    let status = 'pass';

    if (!fm) {
      status = 'error';
      addIssue(issues, 'error', 'skill_frontmatter', relPath, `Missing YAML frontmatter in ${relPath}.`);
    } else {
      if (!fm.name || fm.name.toLowerCase() !== dirSlug.toLowerCase()) {
        status = 'warning';
        addIssue(issues, 'warning', 'skill_name_mismatch', relPath, `Frontmatter name "${fm.name ?? ''}" does not match folder "${dirSlug}".`);
      }
      if (!fm.description) {
        status = 'error';
        addIssue(issues, 'error', 'skill_description', relPath, `Missing frontmatter description in ${relPath}.`);
      } else if (descTokens > 120) {
        status = status === 'error' ? 'error' : 'warning';
        addIssue(issues, 'warning', 'skill_description_budget', relPath, `Description is ~${descTokens} tokens (> 120 budget).`);
      }
    }

    if (dollarDigit) {
      status = status === 'error' ? 'error' : 'warning';
      addIssue(issues, 'warning', 'skill_positional_var', relPath, `Unescaped $<digit> found in ${relPath}; host loaders may substitute positional args.`);
    }
    if (hasSecret) {
      status = 'error';
      addIssue(issues, 'error', 'secret_exposure', relPath, `Potential hardcoded credential in ${relPath}.`);
    }
    if (!untrusted.safe) {
      status = status === 'error' ? 'error' : 'warning';
      addIssue(issues, 'warning', 'untrusted_pattern', relPath, `Skill triggered untrusted-text scan (${untrusted.flagged_patterns.join(', ')}).`);
    }

    results.push({
      id: dirSlug,
      path: relPath,
      description_tokens: descTokens,
      dollar_digit_risk: dollarDigit,
      status,
    });
  }
  return results;
}

/**
 * Audit a workspace for instruction bloat, MCP security hygiene, and portable SKILL.md quality.
 * Reuses context discovery and untrusted-text screening without mutating workspace files.
 */
export function runWorkspaceDoctor(workspaceDir = process.cwd()) {
  const root = path.resolve(workspaceDir);
  if (!existsSync(root)) {
    throw new Error(`Workspace directory does not exist: ${root}`);
  }
  const context = discoverWorkspaceContext(root);
  const issues = [];
  const instructions = inspectInstructions(root, issues);
  const mcp_configs = inspectMcpConfigs(root, issues);
  const skills = inspectDiscoveredSkills(root, context.installed_skills ?? [], issues);

  const errorCount = issues.filter((i) => i.severity === 'error').length;
  const warningCount = issues.filter((i) => i.severity === 'warning').length;
  const status = errorCount > 0 ? 'fail' : warningCount > 0 ? 'warn' : 'pass';

  const report = {
    schema_version: 'prompt-engine.doctor.v1',
    workspace: root,
    status,
    summary: {
      instructions_checked: instructions.length,
      mcp_configs_checked: mcp_configs.length,
      skills_checked: skills.length,
      errors: errorCount,
      warnings: warningCount,
    },
    instructions,
    mcp_configs,
    skills,
    issues,
  };

  return {
    ...report,
    receipt_sha256: canonicalSha256(report),
  };
}
