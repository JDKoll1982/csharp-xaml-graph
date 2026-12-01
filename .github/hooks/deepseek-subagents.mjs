#!/usr/bin/env node
/**
 * Keeps every subagent on the Vizards.deepseek-v4-for-copilot provider.
 *
 * Two modes, both fed the hook payload as JSON on stdin:
 *
 *   prompt    userPromptSubmitted — states the rule in every chat request.
 *   pretool   preToolUse          — denies a subagent launch on any other model.
 *
 * The prompt mode is advice; the preToolUse mode is the enforcement. A `task`
 * call that names no model is denied too, because the runtime would then choose
 * a default this workspace does not allow.
 *
 * Every path returns exit code 0: a crashing command hook is treated as a
 * denial for preToolUse, and a malformed payload must never block a tool.
 */

import { pathToFileURL } from 'node:url';

/** The provider every subagent in this workspace runs on. */
export const ALLOWED_MODEL = 'Vizards.deepseek-v4-for-copilot';

/** The id as written here, as a tool argument spells it, and unqualified. */
const ACCEPTED = new Set([
  'vizards.deepseek-v4-for-copilot',
  'vizards/deepseek-v4-for-copilot',
  'deepseek-v4-for-copilot',
]);

/** What the model is told on every prompt, before it decides how to delegate. */
export const PROMPT_CONTEXT =
  'Subagents in this workspace run on the Vizards.deepseek-v4-for-copilot provider only. '
  + `Pass model "${ALLOWED_MODEL}" on every task call; a hook denies a subagent launched on any other model.`;

/** Runtime names (`task`) and the Claude-compatible aliases both reach the same tool. */
function isSubagentTool(name) {
  return /^(task|agent|subagent)$/i.test(name);
}

function readPayloadArg(source, ...keys) {
  for (const key of keys) {
    if (source && Object.prototype.hasOwnProperty.call(source, key)) {
      return source[key];
    }
  }
  return undefined;
}

/** Tool arguments arrive as an object in camelCase payloads and may be a JSON string in others. */
function argsOf(payload) {
  const raw = readPayloadArg(payload, 'toolArgs', 'tool_input');
  if (typeof raw === 'string') {
    try {
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === 'object' ? parsed : {};
    } catch {
      return {};
    }
  }
  return raw && typeof raw === 'object' ? raw : {};
}

function modelOf(payload) {
  const model = readPayloadArg(argsOf(payload), 'model', 'agentModel');
  return typeof model === 'string' ? model.trim() : '';
}

function refusal(model) {
  if (model) {
    return `${model} is not a Vizards.deepseek-v4-for-copilot model. Launch this subagent with `
      + `model "${ALLOWED_MODEL}".`;
  }
  return 'This subagent names no model, so the runtime would pick its own default. Launch it with '
    + `model "${ALLOWED_MODEL}": every subagent in this workspace runs on that provider.`;
}

/**
 * The hook output for one payload: `{}` lets the call continue on the normal path,
 * a `deny` decision stops it with the reason the agent reads.
 */
export function decide(mode, payload) {
  if (mode !== 'pretool') {
    return { additionalContext: PROMPT_CONTEXT };
  }

  const toolName = readPayloadArg(payload, 'toolName', 'tool_name');
  if (typeof toolName !== 'string' || !isSubagentTool(toolName)) {
    return {};
  }

  const model = modelOf(payload);
  if (model && ACCEPTED.has(model.toLowerCase())) {
    return {};
  }

  return { permissionDecision: 'deny', permissionDecisionReason: refusal(model) };
}

function readStdin() {
  return new Promise((resolve) => {
    let data = '';
    process.stdin.setEncoding('utf8');
    process.stdin.on('data', (chunk) => {
      data += chunk;
    });
    process.stdin.on('end', () => resolve(data));
    process.stdin.on('error', () => resolve(data));
    if (process.stdin.isTTY) {
      resolve('');
    }
  });
}

async function main() {
  const mode = process.argv.includes('pretool') ? 'pretool' : 'prompt';
  let output = {};
  try {
    const raw = await readStdin();
    output = decide(mode, raw.trim() ? JSON.parse(raw) : {});
  } catch {
    // An unreadable payload is not evidence of a bad launch, so nothing is denied.
    output = {};
  }
  process.stdout.write(`${JSON.stringify(output)}\n`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  void main();
}
