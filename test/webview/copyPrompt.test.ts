import { describe, expect, it } from 'vitest';
import { buildFixPrompt } from '../../src/webview/client/reports';

describe('buildFixPrompt: what the copied prompt says', () => {
  it('names the file, the line, and the finding', () => {
    const prompt = buildFixPrompt({
      kind: 'convention',
      title: 'Private field is not written `_camelCase`',
      detail: 'Private field `count` is not written `_camelCase`.',
      file: 'Services/Store.cs',
      line: 42,
    });

    expect(prompt).toContain('Services/Store.cs:42');
    expect(prompt).toContain('Private field `count`');
  });

  it('carries the edges a cycle cites', () => {
    const prompt = buildFixPrompt({
      kind: 'cycle',
      title: 'Cycle of 2: App ↔ SignInPage',
      detail: 'Two types reference each other.',
      file: 'App.xaml.cs',
      line: 24,
      edges: ['App → SignInPage (creates)', 'SignInPage → App (calls ShowLaunchSurfaceForResume)'],
    });

    expect(prompt).toContain('- App → SignInPage (creates)');
    expect(prompt).toContain('ShowLaunchSurfaceForResume');
  });

  it('carries the guard a risk flag came from', () => {
    const prompt = buildFixPrompt({
      kind: 'risk',
      title: 'A catch that does nothing hides the failure',
      detail: 'The catch clause swallows the exception.',
      file: 'Services/Store.cs',
      line: 88,
      guard: 'if (ready)',
      rules: ['workflow.swallowed-catch'],
    });

    expect(prompt).toContain('**Guard**: if (ready)');
    expect(prompt).toContain('- workflow.swallowed-catch');
  });

  it('names the active rules when the finding carries them', () => {
    const prompt = buildFixPrompt({
      kind: 'convention',
      title: 'A connection string is written into source',
      detail: 'A literal carries a password key.',
      file: 'Startup/Profile.cs',
      line: 90,
      rules: ['data.no-credentials', 'mvvm.thin-codebehind'],
    });

    expect(prompt).toContain('- data.no-credentials');
    expect(prompt).toContain('- mvvm.thin-codebehind');
  });

  it('stays a usable prompt when it has only a place', () => {
    const prompt = buildFixPrompt({
      kind: 'risk',
      title: 'A step is still a placeholder',
      detail: 'The step body is a placeholder.',
      file: 'A.cs',
      line: 1,
    });

    expect(prompt).toContain('## Fix:');
    expect(prompt).toContain('A.cs:1');
    expect(prompt).not.toContain('**Involved edges**');
  });
});
