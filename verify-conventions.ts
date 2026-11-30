/** Temporary harness: run the extension's own convention scan against a checkout. */
import { join } from 'node:path';
import { analyzeWorkspace } from './src/graph/analyze';
import { collectSources, collectProjectFiles } from './src/graph/inspect';
import { BUILT_IN_SELECTION } from './src/graph/files';

async function main(): Promise<void> {
  const root = process.argv[2];
  const { csharp, xaml } = collectSources(root, BUILT_IN_SELECTION);
  const model = await analyzeWorkspace({
    workspaceRoot: root,
    csharp,
    xaml,
    grammarWasmPath: join(__dirname, '..', 'media', 'tree-sitter-c_sharp.wasm'),
    projectFiles: collectProjectFiles(root),
  });
  const violations = model.conventionViolations ?? [];
  const byRule = new Map<string, number>();
  for (const violation of violations) {
    byRule.set(violation.rule, (byRule.get(violation.rule) ?? 0) + 1);
  }
  console.log(`files: ${csharp.length} cs, ${xaml.length} xaml`);
  console.log(`total: ${violations.length}`);
  for (const [rule, count] of [...byRule].sort()) {
    console.log(`  ${rule}: ${count}`);
  }
  for (const violation of violations) {
    console.log(`${violation.rule}\t${violation.file}:${violation.line}\t${violation.detail}`);
  }
}

void main();
