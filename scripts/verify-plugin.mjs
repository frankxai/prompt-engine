#!/usr/bin/env node
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { TASK_CLASS_IDS } from '../lib/task-classes.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const errors = [];

const pkg = JSON.parse(readFileSync(path.join(root, 'package.json'), 'utf8'));
const rootPlugin = JSON.parse(readFileSync(path.join(root, 'plugin.json'), 'utf8'));
const claudePlugin = JSON.parse(readFileSync(path.join(root, '.claude-plugin', 'plugin.json'), 'utf8'));
const codexPlugin = JSON.parse(readFileSync(path.join(root, '.codex-plugin', 'plugin.json'), 'utf8'));

for (const [label, manifest] of [
  ['plugin.json', rootPlugin],
  ['.claude-plugin/plugin.json', claudePlugin],
  ['.codex-plugin/plugin.json', codexPlugin],
]) {
  if (manifest.name !== 'prompt-engine') errors.push(`${label}: name must be prompt-engine`);
  if (manifest.version !== pkg.version) errors.push(`${label}: version ${manifest.version} !== package.json ${pkg.version}`);
  if (manifest.license !== pkg.license) errors.push(`${label}: license mismatch`);
}

for (const reqFile of ['schema/mission-packet.schema.json', 'schema/prompt-passport.schema.json', 'lib/lifecycle.mjs', 'lib/adapters.mjs', 'lib/passport.mjs', 'lib/skill-export.mjs']) {
  if (!existsSync(path.join(root, reqFile))) errors.push(`Missing required file: ${reqFile}`);
}

const skillsRoot = path.join(root, 'skills');
if (!existsSync(skillsRoot)) {
  errors.push('Missing skills/ directory');
} else {
  const dirs = readdirSync(skillsRoot, { withFileTypes: true }).filter((d) => d.isDirectory());
  if (dirs.length < 4) errors.push(`Expected at least 4 local skills, found ${dirs.length}`);
  if (claudePlugin.stats?.skills !== dirs.length) {
    errors.push(`.claude-plugin/plugin.json stats.skills (${claudePlugin.stats?.skills}) !== ${dirs.length}`);
  }
  if (claudePlugin.stats?.task_classes !== TASK_CLASS_IDS.length) {
    errors.push(`.claude-plugin/plugin.json stats.task_classes (${claudePlugin.stats?.task_classes}) !== ${TASK_CLASS_IDS.length}`);
  }
  for (const dir of dirs) {
    const skillMdPath = path.join(skillsRoot, dir.name, 'SKILL.md');
    const manifestPath = path.join(skillsRoot, dir.name, 'manifest.json');
    const contractPath = path.join(skillsRoot, dir.name, 'tests', 'contract.md');
    for (const p of [skillMdPath, manifestPath, contractPath]) {
      if (!existsSync(p)) errors.push(`Missing ${path.relative(root, p)}`);
    }
    if (existsSync(skillMdPath)) {
      const content = readFileSync(skillMdPath, 'utf8');
      const fm = /^---\r?\n([\s\S]*?)\r?\n---/.exec(content);
      if (!fm) {
        errors.push(`${dir.name}/SKILL.md missing YAML frontmatter`);
      } else {
        if (!new RegExp(`^name:\\s*${dir.name}\\s*$`, 'm').test(fm[1])) {
          errors.push(`${dir.name}/SKILL.md frontmatter name must match folder name ${dir.name}`);
        }
        if (!/^description:\s*.+/m.test(fm[1])) {
          errors.push(`${dir.name}/SKILL.md frontmatter missing description`);
        }
      }
      if (/\$\d/.test(content)) errors.push(`${dir.name}/SKILL.md contains forbidden $<digit> token`);
      if (!content.includes('Built on SIP')) errors.push(`${dir.name}/SKILL.md missing Built on SIP footer`);
      if (/(?:sk-[A-Za-z0-9]{20,}|ghp_[A-Za-z0-9]{20,}|AKIA[0-9A-Z]{16})/.test(content)) {
        errors.push(`${dir.name}/SKILL.md matched secret pattern`);
      }
    }
  }
}

if (errors.length > 0) {
  console.error('Plugin verification FAILED:');
  for (const err of errors) console.error(`  - ${err}`);
  process.exit(1);
}

console.log(JSON.stringify({ ok: true, name: rootPlugin.name, version: pkg.version, skills: readdirSync(skillsRoot).length }));
