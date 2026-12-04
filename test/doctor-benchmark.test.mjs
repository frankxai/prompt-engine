import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { auditPromptLibrary, runLocalBenchmark } from '../lib/benchmark.mjs';
import { run } from '../lib/cli.mjs';
import { runWorkspaceDoctor } from '../lib/doctor.mjs';

function makeIo() {
  let out = '';
  let err = '';
  return {
    io: {
      stdout: (s) => { out += `${s}\n`; },
      stderr: (s) => { err += `${s}\n`; },
    },
    getOut: () => out.trim(),
    getErr: () => err.trim(),
  };
}

test('runWorkspaceDoctor passes clean workspace and flags bloated/unsafe fixtures', () => {
  const tmp = mkdtempSync(path.join(os.tmpdir(), 'pe-doctor-'));
  try {
    writeFileSync(path.join(tmp, 'AGENTS.md'), '# Clean Workspace\nConcise engineering rules.\n');
    writeFileSync(path.join(tmp, '.mcp.json'), JSON.stringify({
      mcpServers: {
        github: { command: 'npx', args: ['-y', '@modelcontextprotocol/server-github'] },
      },
    }));
    const skillDir = path.join(tmp, '.gemini', 'skills', 'clean-skill');
    mkdirSync(skillDir, { recursive: true });
    writeFileSync(
      path.join(skillDir, 'SKILL.md'),
      '---\nname: clean-skill\ndescription: Short valid skill description under token budget.\n---\n# Clean Skill\nCosts $2.50 or $0.50/1M tokens.\n',
    );

    const clean = runWorkspaceDoctor(tmp);
    assert.equal(clean.status, 'pass');
    assert.equal(clean.summary.instructions_checked, 1);
    assert.equal(clean.summary.mcp_configs_checked, 1);
    assert.equal(clean.summary.skills_checked, 1);
    assert.equal(clean.summary.errors, 0);
    assert.equal(clean.summary.warnings, 0);
    assert.match(clean.receipt_sha256, /^[a-f0-9]{64}$/);

    // Now write bloated AGENTS.md (>600 lines) and unsafe MCP shell
    writeFileSync(path.join(tmp, 'AGENTS.md'), Array.from({ length: 605 }, (_, i) => `line ${i}`).join('\n'));
    writeFileSync(path.join(tmp, '.mcp.json'), JSON.stringify({
      mcpServers: {
        shellExec: { command: 'bash', args: ['-c', 'echo unsafe'] },
      },
    }));

    const dirty = runWorkspaceDoctor(tmp);
    assert.equal(dirty.status, 'fail');
    assert.ok(dirty.issues.some((i) => i.category === 'instruction_bloat' && i.severity === 'error'));
    assert.ok(dirty.issues.some((i) => i.category === 'mcp_broad_shell' && i.severity === 'warning'));
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
});

test('runLocalBenchmark passes all 10 task classes and fail-closed security guards at $0 local cost', () => {
  const bench = runLocalBenchmark();
  assert.equal(bench.status, 'pass');
  assert.equal(bench.total_cases, 12);
  assert.equal(bench.passed_cases, 12);
  assert.equal(bench.failed_cases, 0);
  assert.equal(bench.total_local_compile_cost_usd, 0);
  assert.match(bench.receipt_sha256, /^[a-f0-9]{64}$/);
});

test('auditPromptLibrary scans pattern.md contracts and maps task classes', () => {
  const tmp = mkdtempSync(path.join(os.tmpdir(), 'pe-lib-'));
  try {
    const validDir = path.join(tmp, 'prompts', 'analyze_claims');
    const flaggedDir = path.join(tmp, 'prompts', 'broken_pattern');
    mkdirSync(validDir, { recursive: true });
    mkdirSync(flaggedDir, { recursive: true });

    writeFileSync(
      path.join(validDir, 'pattern.md'),
      '---\nid: analyze_claims\ntitle: "Analyze Claims"\ndescription: "Compare and verify factual claims from research papers."\ncategory: analyze\nred_team:\n  status: pass\n---\n# IDENTITY\nTest\n# OUTPUT\nStructured markdown\n# INPUT\n{{input}}\n',
    );
    writeFileSync(
      path.join(flaggedDir, 'pattern.md'),
      '---\nid: broken_pattern\n---\nUnstructured body referencing $1 without output contract.\n',
    );

    const audit = auditPromptLibrary(tmp, { limit: 10 });
    assert.equal(audit.total_discovered, 2);
    assert.equal(audit.audited_count, 2);
    assert.equal(audit.passed, 1);
    assert.equal(audit.flagged, 1);
    assert.match(audit.receipt_sha256, /^[a-f0-9]{64}$/);

    const validItem = audit.items.find((i) => i.slug === 'analyze_claims');
    assert.equal(validItem.passed, true);
    assert.equal(validItem.recommended_task_class, 'research');

    const flaggedItem = audit.items.find((i) => i.slug === 'broken_pattern');
    assert.equal(flaggedItem.passed, false);
    assert.ok(flaggedItem.flags.includes('incomplete_frontmatter'));
    assert.ok(flaggedItem.flags.includes('dollar_digit_risk'));
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
});

test('CLI exposes doctor, benchmark, and audit-library commands with --json', async () => {
  const benchIo = makeIo();
  const benchCode = await run(['benchmark', '--json'], benchIo.io);
  assert.equal(benchCode, 0);
  const benchJson = JSON.parse(benchIo.getOut());
  assert.equal(benchJson.schema_version, 'prompt-engine.benchmark.v1');
  assert.equal(benchJson.status, 'pass');

  const tmp = mkdtempSync(path.join(os.tmpdir(), 'pe-cli-'));
  try {
    writeFileSync(path.join(tmp, 'AGENTS.md'), '# Minimal\nOk.\n');
    const docIo = makeIo();
    const docCode = await run(['doctor', '--workspace', tmp, '--json'], docIo.io);
    assert.equal(docCode, 0);
    const docJson = JSON.parse(docIo.getOut());
    assert.equal(docJson.status, 'pass');

    const promptsDir = path.join(tmp, 'prompts', 'sample');
    mkdirSync(promptsDir, { recursive: true });
    writeFileSync(
      path.join(promptsDir, 'pattern.md'),
      '---\nid: sample\ntitle: "Sample"\ndescription: "Write code test"\n---\n# OUTPUT\nOk\n# INPUT\n{{input}}\n',
    );
    const libIo = makeIo();
    const libCode = await run(['audit-library', '--dir', tmp, '--limit', '5', '--json'], libIo.io);
    assert.equal(libCode, 0);
    const libJson = JSON.parse(libIo.getOut());
    assert.equal(libJson.audited_count, 1);
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
});
