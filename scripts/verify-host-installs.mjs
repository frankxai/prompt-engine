#!/usr/bin/env node
import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { SUPPORTED_TARGETS } from '../lib/adapters.mjs';

const defaultRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DOLLAR_DIGIT_RE = /\$\d/;

const SKILL_BUNDLE_TARGETS = Object.freeze({
  claude: { relSkillsDir: path.join('.claude', 'skills'), manifestPath: path.join('.claude-plugin', 'plugin.json') },
  codex: { relSkillsDir: path.join('.agents', 'skills'), manifestPath: path.join('.codex-plugin', 'plugin.json') },
  gemini: { relSkillsDir: path.join('.gemini', 'skills'), manifestPath: null },
  opencode: { relSkillsDir: path.join('.opencode', 'skills'), manifestPath: null },
  hermes: { relSkillsDir: path.join('.hermes', 'skills'), manifestPath: null },
});

function readJson(filePath) {
  return JSON.parse(readFileSync(filePath, 'utf8'));
}

function runHubCli(rootDir, args) {
  const binPath = path.join(rootDir, 'bin', 'hub.mjs');
  const res = spawnSync(process.execPath, [binPath, ...args], {
    cwd: rootDir,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
    timeout: 20000,
  });
  return {
    status: res.status ?? 1,
    stdout: (res.stdout ?? '').trim(),
    stderr: (res.stderr ?? '').trim(),
    error: res.error?.message ?? null,
  };
}

/**
 * Extract the `type === 'result'` payload from `claude -p --output-format json` stdout.
 * Supports both JSON array event streams and single-object JSON payloads.
 */
export function extractClaudeResult(rawStdout) {
  const text = String(rawStdout ?? '').trim();
  if (!text) {
    return { parsed: false, ok: false, is_error: true, result_type: null, terminal_reason: null, subtype: null, result_preview: null };
  }
  let parsed;
  try {
    parsed = JSON.parse(text);
  } catch {
    return { parsed: false, ok: false, is_error: true, result_type: null, terminal_reason: null, subtype: null, result_preview: text.slice(0, 200) };
  }

  const resultEntry = Array.isArray(parsed)
    ? parsed.find((item) => item && typeof item === 'object' && item.type === 'result')
    : (parsed && typeof parsed === 'object' && parsed.type === 'result' ? parsed : null);

  if (!resultEntry) {
    return { parsed: true, ok: false, is_error: true, result_type: null, terminal_reason: null, subtype: null, result_preview: null };
  }

  const isError = Boolean(resultEntry.is_error);
  return {
    parsed: true,
    ok: !isError,
    is_error: isError,
    result_type: resultEntry.type,
    terminal_reason: resultEntry.terminal_reason ?? null,
    subtype: resultEntry.subtype ?? null,
    result_preview: typeof resultEntry.result === 'string' ? resultEntry.result.slice(0, 240) : null,
  };
}

/**
 * Validate every skill directory under `skillsRoot` for SKILL.md frontmatter,
 * zero `$<digit>` loader-corruption tokens, SIP footer, and valid JSON manifest.
 */
export function validateSkillDirectory(skillsRoot) {
  const errors = [];
  if (!existsSync(skillsRoot)) {
    return { ok: false, skill_count: 0, skills: [], errors: [`Missing skills directory: ${skillsRoot}`] };
  }
  const entries = readdirSync(skillsRoot, { withFileTypes: true }).filter((d) => d.isDirectory()).sort((a, b) => a.name.localeCompare(b.name));
  if (entries.length === 0) {
    errors.push(`No skill directories found in ${skillsRoot}`);
  }

  const validated = [];
  for (const entry of entries) {
    const dirPath = path.join(skillsRoot, entry.name);
    const skillMdPath = path.join(dirPath, 'SKILL.md');
    const manifestPath = path.join(dirPath, 'manifest.json');
    if (!existsSync(skillMdPath)) {
      errors.push(`${entry.name}: missing SKILL.md`);
      continue;
    }
    const content = readFileSync(skillMdPath, 'utf8');
    const fm = /^---\r?\n([\s\S]*?)\r?\n---/.exec(content);
    if (!fm) {
      errors.push(`${entry.name}/SKILL.md: missing YAML frontmatter`);
    } else if (!new RegExp(`^name:\\s*${entry.name}\\s*$`, 'm').test(fm[1])) {
      errors.push(`${entry.name}/SKILL.md: frontmatter name mismatch`);
    }
    if (DOLLAR_DIGIT_RE.test(content)) {
      errors.push(`${entry.name}/SKILL.md: contains forbidden $<digit> token`);
    }
    if (!content.includes('Built on SIP')) {
      errors.push(`${entry.name}/SKILL.md: missing Built on SIP footer`);
    }

    if (!existsSync(manifestPath)) {
      errors.push(`${entry.name}: missing manifest.json`);
    } else {
      try {
        const manifest = readJson(manifestPath);
        if (manifest.name !== entry.name) {
          errors.push(`${entry.name}/manifest.json: name (${manifest.name}) !== ${entry.name}`);
        }
      } catch (err) {
        errors.push(`${entry.name}/manifest.json: invalid JSON (${err.message})`);
      }
    }
    validated.push(entry.name);
  }

  return { ok: errors.length === 0, skill_count: validated.length, skills: validated, errors };
}

/**
 * Run a read-only `--version` probe for a local CLI binary without touching user config dirs.
 */
export function probeCliVersion(binaryName, { timeoutMs = 20000 } = {}) {
  const isWin = process.platform === 'win32';
  const useCmdShim = isWin && binaryName !== 'node' && binaryName !== 'claude';
  const command = useCmdShim ? 'cmd.exe' : binaryName;
  const args = useCmdShim ? ['/d', '/s', '/c', `${binaryName} --version`] : ['--version'];

  const res = spawnSync(command, args, {
    cwd: tmpdir(),
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
    timeout: timeoutMs,
  });

  const stdout = (res.stdout ?? '').trim();
  const stderr = (res.stderr ?? '').trim();
  const available = res.status === 0 && !res.error && stdout.length > 0;
  const firstLine = stdout.split(/\r?\n/)[0]?.trim() || null;

  return {
    binary: binaryName,
    available,
    exit_code: res.status ?? null,
    version: available ? firstLine : null,
    error: res.error?.message ?? (!available && stderr ? stderr.split(/\r?\n/)[0].slice(0, 160) : null),
  };
}

/**
 * Run one sterile, disposable `claude -p` smoke check in `os.tmpdir()`.
 */
export function runClaudeSmokeCheck({ timeoutMs = 45000 } = {}) {
  const prompt = 'Reply with exactly one token: SMOKE_OK';
  const args = [
    '-p', prompt,
    '--output-format', 'json',
    '--model', 'sonnet',
    '--tools', '',
    '--no-session-persistence',
    '--disable-slash-commands',
    '--setting-sources', '',
  ];
  const res = spawnSync('claude', args, {
    cwd: tmpdir(),
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
    timeout: timeoutMs,
  });

  const extracted = extractClaudeResult(res.stdout);
  return {
    executed: !res.error,
    exit_code: res.status ?? null,
    spawn_error: res.error?.message ?? null,
    ...extracted,
    ok: !res.error && res.status === 0 && extracted.ok,
  };
}

function assertSandboxSafe(candidatePath, sandboxRoot, userHome) {
  const resolved = path.resolve(candidatePath);
  const resolvedSandbox = path.resolve(sandboxRoot);
  if (resolved !== resolvedSandbox && !resolved.startsWith(resolvedSandbox + path.sep)) {
    throw new Error(`Unsafe path outside sandbox: ${resolved}`);
  }
  const resolvedHome = path.resolve(userHome);
  for (const liveDir of ['.claude', '.codex', '.gemini', '.config', '.hermes']) {
    const forbidden = path.join(resolvedHome, liveDir);
    if (resolved === forbidden || resolved.startsWith(forbidden + path.sep)) {
      throw new Error(`Refused touching live user directory: ${forbidden}`);
    }
  }
}

function stageSkillsIntoSandbox(rootDir, exportedSkillDir, targetSkillsDir, sandboxRoot, userHome) {
  assertSandboxSafe(targetSkillsDir, sandboxRoot, userHome);
  mkdirSync(targetSkillsDir, { recursive: true });
  const sourceSkillsRoot = path.join(rootDir, 'skills');
  for (const entry of readdirSync(sourceSkillsRoot, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    cpSync(path.join(sourceSkillsRoot, entry.name), path.join(targetSkillsDir, entry.name), { recursive: true });
  }
  if (existsSync(exportedSkillDir)) {
    const exportedName = path.basename(exportedSkillDir);
    cpSync(exportedSkillDir, path.join(targetSkillsDir, exportedName), { recursive: true });
  }
  return validateSkillDirectory(targetSkillsDir);
}

/**
 * Execute isolated sandbox install, bundle, and CLI checks across all 6 host targets.
 */
export function verifyHostInstalls(options = {}) {
  const rootDir = path.resolve(options.rootDir ?? defaultRoot);
  const userHome = options.homeDir ?? homedir();
  const createdTemp = !options.sandboxDir;
  const sandboxDir = path.resolve(options.sandboxDir ?? mkdtempSync(path.join(tmpdir(), 'pe-host-verify-')));
  const pkg = readJson(path.join(rootDir, 'package.json'));
  const cliProber = options.cliProber ?? probeCliVersion;
  const claudeRunner = options.claudeRunner ?? runClaudeSmokeCheck;

  try {
    const cliChecks = {};
    const versionRes = runHubCli(rootDir, ['--version']);
    cliChecks.version = { ok: versionRes.status === 0 && versionRes.stdout === pkg.version, output: versionRes.stdout };

    const compileRes = runHubCli(rootDir, ['compile', '--prompt', 'Review MCP tool permissions before deploy', '--workspace', rootDir, '--json']);
    const compileJson = compileRes.status === 0 ? JSON.parse(compileRes.stdout) : null;
    cliChecks.compile = {
      ok: Boolean(compileJson?.mission?.mission_id && compileJson?.passport?.passport_id && compileJson?.mission?.lifecycle?.stage_4_prompt_compilation?.cost_contract?.local_first === true),
      mission_id: compileJson?.mission?.mission_id ?? null,
      passport_id: compileJson?.passport?.passport_id ?? null,
    };

    const historyFile = path.join(sandboxDir, '.prompt-engine', 'history.jsonl');
    assertSandboxSafe(historyFile, sandboxDir, userHome);
    const passportRes = runHubCli(rootDir, ['passport', '--prompt', 'Audit MCP server auth', '--history', historyFile, '--json']);
    const passportJson = passportRes.status === 0 ? JSON.parse(passportRes.stdout) : null;
    cliChecks.passport = {
      ok: Boolean(passportJson?.passport?.content_sha256 && passportJson?.history_count === 1 && existsSync(historyFile)),
      passport_id: passportJson?.passport?.passport_id ?? null,
      history_count: passportJson?.history_count ?? 0,
    };

    const exportedOutRoot = path.join(sandboxDir, 'exported-skills');
    assertSandboxSafe(exportedOutRoot, sandboxDir, userHome);
    const exportRes = runHubCli(rootDir, ['export-skill', '--prompt', 'Audit MCP server auth', '--slug', 'sandbox-mcp-audit', '--out', exportedOutRoot, '--json']);
    const exportJson = exportRes.status === 0 ? JSON.parse(exportRes.stdout) : null;
    const exportedSkillDir = path.join(exportedOutRoot, 'sandbox-mcp-audit');
    const exportedValidation = validateSkillDirectory(exportedOutRoot);
    const evalCasesPath = path.join(exportedSkillDir, 'evals', 'cases.v1.json');
    let evalCasesValid = false;
    if (existsSync(evalCasesPath)) {
      const cases = readJson(evalCasesPath);
      evalCasesValid = Array.isArray(cases.cases) && cases.cases.length >= 2;
    }
    cliChecks.export_skill = {
      ok: exportRes.status === 0 && exportJson?.exported?.files?.length === 5 && exportedValidation.ok && evalCasesValid,
      slug: exportJson?.exported?.slug ?? null,
      files: exportJson?.exported?.files ?? [],
      errors: exportedValidation.errors,
    };

    const claudeAgentsDir = path.join(sandboxDir, 'claude-home', '.claude', 'agents');
    assertSandboxSafe(claudeAgentsDir, sandboxDir, userHome);
    const dryRes = runHubCli(rootDir, ['install', '--target', claudeAgentsDir, '--dry-run', '--json']);
    const dryJson = dryRes.status === 0 ? JSON.parse(dryRes.stdout) : null;
    const installRes = runHubCli(rootDir, ['install', '--target', claudeAgentsDir, '--json']);
    const installJson = installRes.status === 0 ? JSON.parse(installRes.stdout) : null;
    const idempotentRes = runHubCli(rootDir, ['install', '--target', claudeAgentsDir, '--json']);
    const idempotentJson = idempotentRes.status === 0 ? JSON.parse(idempotentRes.stdout) : null;
    const installedFiles = existsSync(claudeAgentsDir) ? readdirSync(claudeAgentsDir).filter((f) => f.endsWith('.md')) : [];
    cliChecks.install_agents = {
      ok: dryJson?.planned?.length === 13 && installJson?.installed?.length === 13 && idempotentJson?.unchanged?.length === 13 && installedFiles.length === 13,
      planned: dryJson?.planned?.length ?? 0,
      installed: installJson?.installed?.length ?? 0,
      unchanged_on_rerun: idempotentJson?.unchanged?.length ?? 0,
    };

    const cliProbes = {};
    for (const bin of ['node', 'claude', 'codex', 'gemini', 'opencode', 'hermes']) {
      cliProbes[bin] = options.skipCliProbes
        ? { binary: bin, available: false, exit_code: null, version: null, error: 'skipped' }
        : cliProber(bin);
    }

    const claudeSmoke = options.skipClaudeSmoke
      ? { executed: false, ok: false, is_error: false, subtype: 'skipped', terminal_reason: null, result_preview: null }
      : claudeRunner();

    const targets = {};
    for (const target of SUPPORTED_TARGETS) {
      const adaptRes = runHubCli(rootDir, ['adapt', '--prompt', 'Design an agent stop-condition gate', '--target', target, '--json']);
      const adaptJson = adaptRes.status === 0 ? JSON.parse(adaptRes.stdout) : null;
      const adaptOk = Boolean(adaptJson?.adapted?.target === target && adaptJson?.adapted?.adapted_prompt?.length > 20);

      if (target === 'chatgpt') {
        const chatgptDir = path.join(sandboxDir, 'chatgpt-bundle');
        assertSandboxSafe(chatgptDir, sandboxDir, userHome);
        mkdirSync(chatgptDir, { recursive: true });
        const instructionsPath = path.join(chatgptDir, 'project-instructions.md');
        writeFileSync(instructionsPath, `${adaptJson?.adapted?.adapted_prompt ?? ''}\n`, 'utf8');
        const hasFallback = existsSync(instructionsPath) && readFileSync(instructionsPath, 'utf8').includes('Manual fallback');
        targets[target] = {
          target,
          status: adaptOk && hasFallback ? 'DOCUMENTED_MANUAL' : 'FAILED',
          adapt_ok: adaptOk,
          cli_probe: null,
          bundle_verified: hasFallback,
          local_install_verified: false,
          notes: 'ChatGPT Projects / Custom GPT has no local CLI binary; adapted Project Instructions + manual paste fallback verified in sandbox.',
        };
        continue;
      }

      const spec = SKILL_BUNDLE_TARGETS[target];
      const hostHome = path.join(sandboxDir, `${target}-home`);
      const targetSkillsDir = path.join(hostHome, spec.relSkillsDir);
      const skillsCheck = stageSkillsIntoSandbox(rootDir, exportedSkillDir, targetSkillsDir, sandboxDir, userHome);

      let manifestOk = true;
      let manifestDetail = null;
      if (spec.manifestPath) {
        const fullManifestPath = path.join(rootDir, spec.manifestPath);
        const manifest = readJson(fullManifestPath);
        manifestOk = manifest.name === 'prompt-engine' && manifest.version === pkg.version && manifest.license === pkg.license;
        manifestDetail = { path: spec.manifestPath.replace(/\\/g, '/'), ok: manifestOk, version: manifest.version };
      }

      if (target === 'opencode') {
        const opencodeConfigPath = path.join(hostHome, 'opencode.json');
        assertSandboxSafe(opencodeConfigPath, sandboxDir, userHome);
        writeFileSync(opencodeConfigPath, `${JSON.stringify({ skills: [spec.relSkillsDir.replace(/\\/g, '/')] }, null, 2)}\n`, 'utf8');
        const parsedOpenCode = readJson(opencodeConfigPath);
        manifestOk = manifestOk && Array.isArray(parsedOpenCode.skills) && parsedOpenCode.skills.length === 1;
      }

      const probe = cliProbes[target];
      const bundleOk = adaptOk && skillsCheck.ok && manifestOk;
      const isClaudeInstalled = target === 'claude' && cliChecks.install_agents.ok && bundleOk;
      const status = isClaudeInstalled
        ? 'VERIFIED_LOCAL_INSTALL'
        : (bundleOk ? 'VERIFIED_ADAPTER_BUNDLE' : 'FAILED');

      targets[target] = {
        target,
        status,
        adapt_ok: adaptOk,
        cli_probe: probe,
        manifest: manifestDetail,
        skills_verified: skillsCheck,
        local_install_verified: isClaudeInstalled,
        notes: target === 'claude'
          ? `Native \`install\` copied 13 agents + ${skillsCheck.skill_count} skills in sandbox; sterile \`claude -p\` smoke ok=${claudeSmoke.ok}${claudeSmoke.result_preview ? ` (${claudeSmoke.result_preview})` : ''}.`
          : `Adapted prompt, ${skillsCheck.skill_count} SKILL.md packages, and local CLI probe (${probe.available ? probe.version : 'unavailable'}) verified in sandbox without touching live user dirs.`,
      };
    }

    const summary = {
      total_targets: SUPPORTED_TARGETS.length,
      verified_local_install: Object.values(targets).filter((t) => t.status === 'VERIFIED_LOCAL_INSTALL').length,
      verified_adapter_bundle: Object.values(targets).filter((t) => t.status === 'VERIFIED_ADAPTER_BUNDLE').length,
      documented_manual: Object.values(targets).filter((t) => t.status === 'DOCUMENTED_MANUAL').length,
      failed: Object.values(targets).filter((t) => t.status === 'FAILED').length,
    };

    const receipt = {
      schema_version: '1.0.0',
      generated_at: new Date().toISOString(),
      package: { name: pkg.name, version: pkg.version },
      sandbox_only: true,
      live_home_dirs_modified: false,
      cli_workflows: cliChecks,
      cli_probes: cliProbes,
      claude_smoke_check: claudeSmoke,
      targets,
      summary,
      ok: summary.failed === 0 && Object.values(cliChecks).every((c) => c.ok),
    };

    if (options.writeReceiptPath) {
      const receiptOut = path.resolve(options.writeReceiptPath);
      mkdirSync(path.dirname(receiptOut), { recursive: true });
      writeFileSync(receiptOut, `${JSON.stringify(receipt, null, 2)}\n`, 'utf8');
    }

    return receipt;
  } finally {
    if (createdTemp && !options.keepSandbox) {
      rmSync(sandboxDir, { recursive: true, force: true });
    }
  }
}

const isEntrypoint = process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;
if (isEntrypoint) {
  const receiptPath = path.join(defaultRoot, 'docs', 'INSTALL_TEST_RECEIPT_2026-12-04.json');
  const receipt = verifyHostInstalls({ rootDir: defaultRoot, writeReceiptPath: receiptPath });
  console.log(JSON.stringify({
    ok: receipt.ok,
    receipt_path: 'docs/INSTALL_TEST_RECEIPT_2026-12-04.json',
    summary: receipt.summary,
    claude_smoke_ok: receipt.claude_smoke_check.ok,
    claude_smoke_reason: receipt.claude_smoke_check.terminal_reason,
  }, null, 2));
  if (!receipt.ok) {
    process.exitCode = 1;
  }
}
