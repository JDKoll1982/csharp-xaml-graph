import { describe, expect, it } from 'vitest';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

/**
 * The guard is a Python script the Copilot runtime runs on four hook events, so these tests drive it
 * the way the runtime does: payload on stdin, one JSON object on stdout, exit code 0.
 */

const hookScript = join(process.cwd(), '.github', 'hooks', 'subagent-model-guard.py');
const hookConfig = join(process.cwd(), '.github', 'hooks', 'subagent-model-guard.json');

const PREFERRED = 'deepseek/deepseek-flash';

/** The first interpreter on this machine that runs the script; undefined when there is none. */
function interpreter(): string | undefined {
  for (const candidate of ['python3', 'python']) {
    const probe = spawnSync(candidate, ['--version'], { encoding: 'utf8' });
    if (probe.status === 0) {
      return candidate;
    }
  }
  return undefined;
}

const python = interpreter();

interface HookRun {
  code: number;
  output: Record<string, unknown>;
}

function run(mode: 'context' | 'pretool', stdin: string): HookRun {
  const result = spawnSync(python as string, [hookScript, mode], { input: stdin, encoding: 'utf8' });
  const text = (result.stdout ?? '').trim();
  return {
    code: result.status ?? -1,
    output: text ? JSON.parse(text) as Record<string, unknown> : {},
  };
}

const subagent = (toolArgs: unknown, key = 'toolName'): string =>
  JSON.stringify({ [key]: 'task', [key === 'toolName' ? 'toolArgs' : 'tool_input']: toolArgs });

describe('the subagent model guard configuration', () => {
  const config = JSON.parse(readFileSync(hookConfig, 'utf8')) as {
    version: number;
    hooks: Record<string, { bash: string; powershell: string; matcher?: string }[]>;
  };

  it('is a version 1 file that states the policy on every request and inside every subagent', () => {
    expect(config.version).toBe(1);
    expect(Object.keys(config.hooks).sort())
      .toEqual(['preToolUse', 'sessionStart', 'subagentStart', 'userPromptSubmitted']);
  });

  it('runs the same script in context mode on the three context events', () => {
    for (const event of ['sessionStart', 'subagentStart', 'userPromptSubmitted']) {
      const entries = config.hooks[event];
      expect(entries, event).toHaveLength(1);
      expect(entries[0].bash, event).toContain('subagent-model-guard.py context');
      expect(entries[0].powershell, event).toContain("'context'");
    }
  });

  it('gates the subagent tool before it runs, naming every alias the runtime may use', () => {
    const entries = config.hooks.preToolUse;
    expect(entries).toHaveLength(1);
    for (const alias of ['task', 'Task', 'Agent', 'runSubagent']) {
      expect(entries[0].matcher, alias).toContain(alias);
    }
    expect(entries[0].bash).toContain('subagent-model-guard.py pretool');
    expect(entries[0].powershell).toContain("'pretool'");
  });
});

describe.skipIf(!python)('the subagent model guard, run as the runtime runs it', () => {
  it('states the policy as context, preferring DeepSeek V4.1 Flash and naming the rest', () => {
    const { code, output } = run('context', JSON.stringify({ prompt: 'refactor the parser' }));

    expect(code).toBe(0);
    const text = String(output.additionalContext);
    expect(text).toContain('Vizards.deepseek-v4-for-copilot');
    expect(text).toContain(`\`${PREFERRED}\``);
    expect(text).toContain('deepseek/deepseek-v4-pro');
    expect(text).toContain('must be passed explicitly');
  });

  it('allows every model the installed extension contributes', () => {
    for (const model of [PREFERRED, 'deepseek/deepseek-v4-flash', 'deepseek/deepseek-v4-pro']) {
      expect(run('pretool', subagent({ model })).output, model).toEqual({});
    }
  });

  it('allows the id with or without the provider prefix', () => {
    expect(run('pretool', subagent({ model: 'deepseek-flash' })).output).toEqual({});
    expect(run('pretool', subagent({ model: 'DEEPSEEK/DeepSeek-Flash' })).output).toEqual({});
  });

  it('denies another provider and says which model to use instead', () => {
    const { code, output } = run('pretool', subagent({ model: 'gpt-5.6-luna' }));

    expect(code).toBe(0);
    expect(output.permissionDecision).toBe('deny');
    const reason = String(output.permissionDecisionReason);
    expect(reason).toContain('gpt-5.6-luna');
    expect(reason).toContain(PREFERRED);
  });

  it('denies a launch that names no model, because the runtime would pick another provider', () => {
    const { output } = run('pretool', subagent({ agent_type: 'explore' }));

    expect(output.permissionDecision).toBe('deny');
    expect(String(output.permissionDecisionReason)).toContain('no model was passed');
    expect(String(output.permissionDecisionReason)).toContain(PREFERRED);
  });

  it('reads arguments that arrive as a JSON string in the snake_case payload', () => {
    const payload = JSON.stringify({
      tool_name: 'Agent',
      tool_input: JSON.stringify({ model: PREFERRED }),
    });
    expect(run('pretool', payload).output).toEqual({});

    const refused = JSON.stringify({
      tool_name: 'Agent',
      tool_input: JSON.stringify({ model: 'claude-sonnet-5' }),
    });
    expect(run('pretool', refused).output.permissionDecision).toBe('deny');
  });

  it('leaves every other tool alone', () => {
    const payload = JSON.stringify({ toolName: 'view', toolArgs: { filePath: 'README.md' } });

    expect(run('pretool', payload).output).toEqual({});
  });

  it('is fail-open: an unreadable payload produces no decision and still exits 0', () => {
    expect(run('pretool', 'not json')).toEqual({ code: 0, output: {} });
    expect(run('pretool', '')).toEqual({ code: 0, output: {} });
  });
});
