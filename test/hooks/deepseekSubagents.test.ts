import { describe, expect, it } from 'vitest';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const hookScript = join(process.cwd(), '.github', 'hooks', 'deepseek-subagents.mjs');
const hookConfig = join(process.cwd(), '.github', 'hooks', 'deepseek-subagents.json');

const ALLOWED = 'Vizards.deepseek-v4-for-copilot';

interface HookRun {
  code: number;
  output: Record<string, unknown>;
}

function run(mode: 'prompt' | 'pretool', stdin: string): HookRun {
  const result = spawnSync(process.execPath, [hookScript, mode], { input: stdin, encoding: 'utf8' });
  const text = (result.stdout ?? '').trim();
  return {
    code: result.status ?? -1,
    output: text ? JSON.parse(text) as Record<string, unknown> : {},
  };
}

const task = (toolArgs: unknown): string => JSON.stringify({ toolName: 'task', toolArgs });

describe('the deepseek subagent hook configuration', () => {
  const config = JSON.parse(readFileSync(hookConfig, 'utf8')) as {
    version: number;
    hooks: Record<string, { bash: string; powershell: string; matcher?: string }[]>;
  };

  it('is a version 1 file with exactly the two events the rule needs', () => {
    expect(config.version).toBe(1);
    expect(Object.keys(config.hooks).sort()).toEqual(['preToolUse', 'userPromptSubmitted']);
  });

  it('runs on every chat request and injects the rule', () => {
    const entries = config.hooks.userPromptSubmitted;
    expect(entries).toHaveLength(1);
    expect(entries[0].bash).toContain('deepseek-subagents.mjs prompt');
    expect(entries[0].powershell).toContain('deepseek-subagents.mjs');
    expect(entries[0].powershell).toContain("'prompt'");
  });

  it('gates the subagent tool only, on both shells', () => {
    const entries = config.hooks.preToolUse;
    expect(entries).toHaveLength(1);
    expect(entries[0].matcher).toMatch(/task/i);
    expect(entries[0].matcher).toMatch(/agent/i);
    expect(entries[0].bash).toContain('deepseek-subagents.mjs pretool');
    expect(entries[0].powershell).toContain("'pretool'");
  });
});

describe('the deepseek subagent hook: every chat request', () => {
  it('states the provider rule as additional context', () => {
    const { code, output } = run('prompt', JSON.stringify({ prompt: 'refactor the parser' }));

    expect(code).toBe(0);
    expect(String(output.additionalContext)).toContain(ALLOWED);
    expect(String(output.additionalContext)).toContain('only');
  });
});

describe('the deepseek subagent hook: launching a subagent', () => {
  it('allows the provider-qualified model', () => {
    const { code, output } = run('pretool', task({ model: ALLOWED, agent_type: 'explore' }));

    expect(code).toBe(0);
    expect(output).toEqual({});
  });

  it('allows the casing and separators a tool argument may use', () => {
    for (const model of ['vizards.deepseek-v4-for-copilot', 'Vizards/deepseek-v4-for-copilot', 'deepseek-v4-for-copilot']) {
      expect(run('pretool', task({ model })).output, model).toEqual({});
    }
  });

  it('denies another model and names the one it wants', () => {
    const { code, output } = run('pretool', task({ model: 'deepseek/deepseek-flash' }));

    expect(code).toBe(0);
    expect(output.permissionDecision).toBe('deny');
    expect(String(output.permissionDecisionReason)).toContain('deepseek/deepseek-flash');
    expect(String(output.permissionDecisionReason)).toContain(ALLOWED);
  });

  it('denies a launch that names no model at all', () => {
    const { output } = run('pretool', task({ agent_type: 'explore' }));

    expect(output.permissionDecision).toBe('deny');
    expect(String(output.permissionDecisionReason)).toContain('names no model');
    expect(String(output.permissionDecisionReason)).toContain(ALLOWED);
  });

  it('reads the arguments when they arrive as a JSON string in the snake_case payload', () => {
    const payload = JSON.stringify({
      tool_name: 'Agent',
      tool_input: JSON.stringify({ model: ALLOWED }),
    });
    expect(run('pretool', payload).output).toEqual({});

    const refused = JSON.stringify({
      tool_name: 'Agent',
      tool_input: JSON.stringify({ model: 'gpt-5.6-luna' }),
    });
    expect(run('pretool', refused).output.permissionDecision).toBe('deny');
  });

  it('leaves every other tool alone', () => {
    const payload = JSON.stringify({ toolName: 'view', toolArgs: { filePath: 'README.md' } });

    expect(run('pretool', payload).output).toEqual({});
  });

  it('never blocks on a payload it cannot read', () => {
    expect(run('pretool', 'not json').output).toEqual({});
    expect(run('pretool', '').output).toEqual({});
  });
});
