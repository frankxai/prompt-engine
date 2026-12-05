import { createInterface } from 'node:readline';
import { adaptMission, SUPPORTED_TARGETS } from './adapters.mjs';
import { runLocalBenchmark } from './benchmark.mjs';
import { runWorkspaceDoctor } from './doctor.mjs';
import { BLUEPRINT_TARGETS, exportIntegrationBlueprint } from './integrations.mjs';
import { compileMission } from './lifecycle.mjs';
import { VERSION } from './cli.mjs';
import { generateRepoMap } from './repo-map.mjs';
import { TASK_CLASS_IDS } from './task-classes.mjs';

export const MCP_PROTOCOL_VERSION = '2025-06-18';

export const MCP_TOOLS = Object.freeze([
  {
    name: 'compile_mission',
    description: 'Compile a raw intent prompt through the 8-stage zero-cost Prompt Engine lifecycle.',
    inputSchema: {
      type: 'object',
      additionalProperties: false,
      required: ['prompt'],
      properties: {
        prompt: { type: 'string', minLength: 1 },
        task_class: { type: 'string', enum: TASK_CLASS_IDS },
        strategy: { type: 'string', enum: ['compress', 'sharpen', 'structure', 'decompose'] },
        visibility: { type: 'string', enum: ['public', 'private'] },
      },
    },
  },
  {
    name: 'adapt_mission',
    description: 'Compile and adapt a mission for Claude, Codex, Gemini, ChatGPT, OpenCode, or Hermes.',
    inputSchema: {
      type: 'object',
      additionalProperties: false,
      required: ['prompt', 'target'],
      properties: {
        prompt: { type: 'string', minLength: 1 },
        target: { type: 'string', enum: SUPPORTED_TARGETS },
        task_class: { type: 'string', enum: TASK_CLASS_IDS },
        visibility: { type: 'string', enum: ['public', 'private'] },
        destination_visibility: { type: 'string', enum: ['public', 'private'] },
      },
    },
  },
  {
    name: 'export_blueprint',
    description: 'Export a fail-closed, env-ref-only frontier integration blueprint (Composio, n8n, Cloudflare, Vercel, GitHub Actions).',
    inputSchema: {
      type: 'object',
      additionalProperties: false,
      required: ['prompt', 'target'],
      properties: {
        prompt: { type: 'string', minLength: 1 },
        target: { type: 'string', enum: BLUEPRINT_TARGETS },
        slug: { type: 'string' },
        visibility: { type: 'string', enum: ['public', 'private'] },
        destination_visibility: { type: 'string', enum: ['public', 'private'] },
      },
    },
  },
  {
    name: 'doctor_workspace',
    description: 'Read-only hygiene audit checking AGENTS/CLAUDE line budgets, MCP configs, and portable SKILL.md compliance.',
    inputSchema: {
      type: 'object',
      additionalProperties: false,
      properties: {
        workspace: { type: 'string' },
      },
    },
  },
  {
    name: 'repo_map',
    description: 'Generate a read-only Turn-0 Repository Atlas for agents and human engineers.',
    inputSchema: {
      type: 'object',
      additionalProperties: false,
      properties: {
        workspace: { type: 'string' },
      },
    },
  },
  {
    name: 'benchmark_local',
    description: 'Run deterministic zero-dollar benchmark across all 10 task classes and security boundary checks.',
    inputSchema: {
      type: 'object',
      additionalProperties: false,
      properties: {},
    },
  },
]);

function rpcResult(id, result) {
  return { jsonrpc: '2.0', id, result };
}

function rpcError(id, code, message) {
  return { jsonrpc: '2.0', id, error: { code, message } };
}

function executeTool(name, rawArgs = {}) {
  const args = rawArgs && typeof rawArgs === 'object' ? rawArgs : {};
  if (name === 'compile_mission') {
    if (typeof args.prompt !== 'string' || !args.prompt.trim()) {
      throw new Error('compile_mission requires a non-empty prompt string.');
    }
    return compileMission(args.prompt, {
      taskClass: args.task_class ?? null,
      strategy: args.strategy ?? null,
      visibility: args.visibility ?? 'public',
    });
  }

  if (name === 'adapt_mission') {
    if (typeof args.prompt !== 'string' || !args.prompt.trim()) {
      throw new Error('adapt_mission requires a non-empty prompt string.');
    }
    const mission = compileMission(args.prompt, {
      taskClass: args.task_class ?? null,
      visibility: args.visibility ?? 'public',
    });
    return adaptMission(mission, args.target, {
      destinationVisibility: args.destination_visibility,
    });
  }

  if (name === 'export_blueprint') {
    if (typeof args.prompt !== 'string' || !args.prompt.trim()) {
      throw new Error('export_blueprint requires a non-empty prompt string.');
    }
    const mission = compileMission(args.prompt, {
      visibility: args.visibility ?? 'public',
    });
    return exportIntegrationBlueprint(mission, args.target, {
      slug: args.slug,
      destinationVisibility: args.destination_visibility,
    });
  }

  if (name === 'doctor_workspace') {
    return runWorkspaceDoctor(args.workspace ?? process.cwd());
  }

  if (name === 'repo_map') {
    return generateRepoMap(args.workspace ?? process.cwd());
  }

  if (name === 'benchmark_local') {
    return runLocalBenchmark();
  }

  throw new Error(`Unknown tool "${name}".`);
}

/**
 * Handle a single parsed JSON-RPC 2.0 MCP message without side-effecting global state or network calls.
 * Notifications (like `notifications/initialized`) return null because JSON-RPC expects no reply.
 */
export function handleMcpRequest(msg) {
  if (!msg || typeof msg !== 'object' || msg.jsonrpc !== '2.0' || typeof msg.method !== 'string') {
    return rpcError(msg?.id ?? null, -32600, 'Invalid JSON-RPC 2.0 request.');
  }

  const { id, method, params } = msg;

  if (method === 'notifications/initialized') {
    return null;
  }

  if (method === 'initialize') {
    return rpcResult(id ?? null, {
      protocolVersion: MCP_PROTOCOL_VERSION,
      capabilities: { tools: { listChanged: false } },
      serverInfo: {
        name: 'prompt-engine',
        version: VERSION,
      },
    });
  }

  if (method === 'ping') {
    return rpcResult(id ?? null, {});
  }

  if (method === 'tools/list') {
    return rpcResult(id ?? null, { tools: MCP_TOOLS });
  }

  if (method === 'tools/call') {
    const toolName = String(params?.name ?? '');
    if (!toolName) {
      return rpcError(id ?? null, -32602, 'tools/call requires params.name.');
    }
    try {
      const output = executeTool(toolName, params?.arguments ?? {});
      return rpcResult(id ?? null, {
        content: [{ type: 'text', text: JSON.stringify(output, null, 2) }],
      });
    } catch (error) {
      return rpcResult(id ?? null, {
        isError: true,
        content: [{ type: 'text', text: JSON.stringify({ ok: false, error: error.message }) }],
      });
    }
  }

  return rpcError(id ?? null, -32601, `Method not found: ${method}`);
}

/**
 * Run a newline-delimited STDIO MCP server over stdin/stdout without writing telemetry noise to stdout.
 */
export function startStdioMcpServer({ input = process.stdin, output = process.stdout } = {}) {
  const rl = createInterface({ input, crlfDelay: Infinity });
  rl.on('line', (line) => {
    const trimmed = line.trim();
    if (!trimmed) return;
    let parsed;
    try {
      parsed = JSON.parse(trimmed);
    } catch {
      output.write(`${JSON.stringify(rpcError(null, -32700, 'Parse error'))}\n`);
      return;
    }
    const response = handleMcpRequest(parsed);
    if (response !== null) {
      output.write(`${JSON.stringify(response)}\n`);
    }
  });
  return rl;
}
