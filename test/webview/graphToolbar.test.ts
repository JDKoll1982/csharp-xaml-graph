import { describe, expect, it } from 'vitest';
import { renderHtml } from '../../src/webview/html';

const markup = renderHtml({
  webview: { cspSource: 'vscode-webview:' } as never,
  scriptUri: { toString: () => 'vscode-webview://main.js' } as never,
  styleUri: { toString: () => 'vscode-webview://main.css' } as never,
  nonce: 'test-nonce',
} as never);

const parsed = (): Document => {
  const doc = document.implementation.createHTMLDocument('graph');
  doc.body.innerHTML = markup.replace(/^[\s\S]*<body>/, '').replace(/<\/body>[\s\S]*$/, '');
  return doc;
};

const rowOf = (id: string): Element | null => parsed().getElementById(id)?.closest('.row') ?? null;

describe('the served dependency-graph toolbar', () => {
  it('still renders exactly three rows, in the pinned order', () => {
    const rows = [...parsed().querySelectorAll<HTMLElement>('#toolbar > .row')];

    expect(rows).toHaveLength(3);
    expect(rows.map((row) => row.className)).toEqual(['row inputs', 'row checks', 'row actions']);
  });

  it('keeps the navigation and sync controls inside the existing rows', () => {
    expect(rowOf('back')?.className).toBe('row actions');
    expect(rowOf('forward')?.className).toBe('row actions');
    expect(rowOf('sync-editor')?.className).toBe('row checks');
    expect(rowOf('changed-only')?.className).toBe('row checks');
  });

  it('still holds no select in the checks row', () => {
    const checks = parsed().querySelector('.row.checks') as HTMLElement;

    expect(checks.querySelectorAll('select')).toHaveLength(0);
  });

  it('names the history buttons as the reader sees them', () => {
    const doc = parsed();

    expect(doc.getElementById('back')?.textContent?.trim()).toBe('Back');
    expect(doc.getElementById('forward')?.textContent?.trim()).toBe('Forward');
    expect(`${doc.getElementById('sync-editor')?.parentElement?.textContent ?? ''}`.trim())
      .toBe('Sync with editor');
    expect(`${doc.getElementById('changed-only')?.parentElement?.textContent ?? ''}`.trim())
      .toBe('Changed in Git only');
  });
});
