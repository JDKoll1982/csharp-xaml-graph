import * as vscode from 'vscode';
import type { ConventionCategory, ConventionSeverity } from '../conventions/catalog';
import type { FindingKind, FindingSeverity, GraphModel, NodeLayer } from '../graph/model';
import type { StartKind, WorkflowIndex } from '../workflow/model';
import type { RepoRiskScan } from '../workflow/repoRisks';
import {
  buildValidationSnapshot,
  conventionsFromModel,
  queryConventionViolations,
  queryDependencyFindings,
  queryDependencySearch,
  queryRepoRisks,
  querySummary,
  queryTypeNeighborhood,
  queryWorkflowList,
  queryWorkflowTrace,
} from './query';

export interface AiToolContext {
  getModel: () => Promise<GraphModel>;
  getWorkflowIndex: () => Promise<WorkflowIndex>;
  readWorkflowFile: (path: string) => Promise<string>;
  getProjectText: () => string;
  /** Every C# file in the repository, scanned by the risk rules — not one sequence's files. */
  getRepoRisks: () => Promise<RepoRiskScan>;
}

function jsonResult(payload: unknown): vscode.LanguageModelToolResult {
  return new vscode.LanguageModelToolResult([
    new vscode.LanguageModelTextPart(JSON.stringify(payload, null, 2)),
  ]);
}

export function registerAiTools(
  context: vscode.ExtensionContext,
  deps: AiToolContext,
): void {
  if (typeof vscode.lm?.registerTool !== 'function') {
    return;
  }

  const register = <T>(name: string, tool: vscode.LanguageModelTool<T>): void => {
    context.subscriptions.push(vscode.lm.registerTool(name, tool));
  };

  register<Record<string, never>>('csharpXamlGraph_summary', {
    async invoke() {
      const model = await deps.getModel();
      const index = await deps.getWorkflowIndex();
      return jsonResult(querySummary(model, conventionsFromModel(model), index));
    },
  });

  register<{
    query?: string;
    type?: string;
    hops?: number;
    layer?: NodeLayer;
    module?: string;
    limit?: number;
  }>('csharpXamlGraph_searchTypes', {
    async invoke(options) {
      const model = await deps.getModel();
      const input = options.input ?? {};
      if (input.type) {
        return jsonResult(queryTypeNeighborhood(model, input.type, input.hops ?? 1));
      }
      return jsonResult(queryDependencySearch(model, {
        query: input.query,
        layer: input.layer,
        module: input.module,
        limit: input.limit,
      }));
    },
  });

  register<{
    kind?: FindingKind;
    severity?: FindingSeverity;
    file?: string;
    query?: string;
    limit?: number;
  }>('csharpXamlGraph_findings', {
    async invoke(options) {
      const model = await deps.getModel();
      return jsonResult(queryDependencyFindings(model, options.input ?? {}));
    },
  });

  register<{
    category?: ConventionCategory;
    severity?: ConventionSeverity;
    rule?: string;
    file?: string;
    query?: string;
    limit?: number;
  }>('csharpXamlGraph_conventions', {
    async invoke(options) {
      const model = await deps.getModel();
      return jsonResult(queryConventionViolations(conventionsFromModel(model), options.input ?? {}));
    },
  });

  register<{
    sequence?: string;
    query?: string;
    startKind?: StartKind;
    file?: string;
    limit?: number;
  }>('csharpXamlGraph_workflows', {
    async invoke(options) {
      const index = await deps.getWorkflowIndex();
      const input = options.input ?? {};
      if (input.sequence) {
        const trace = await queryWorkflowTrace(
          index,
          input.sequence,
          deps.readWorkflowFile,
          deps.getProjectText(),
        );
        return jsonResult(trace);
      }
      return jsonResult(queryWorkflowList(index, {
        query: input.query,
        startKind: input.startKind,
        file: input.file,
        limit: input.limit,
      }));
    },
  });

  register<{
    rule?: string;
    severity?: 'high' | 'medium' | 'low';
    file?: string;
    query?: string;
    limit?: number;
  }>('csharpXamlGraph_risks', {
    async invoke(options) {
      return jsonResult(queryRepoRisks(await deps.getRepoRisks(), options.input ?? {}));
    },
  });

  register<{
    maxDependencyFindings?: number;
    maxConventionViolations?: number;
    maxWorkflowSequences?: number;
  }>('csharpXamlGraph_auditSnapshot', {
    async invoke(options) {
      const model = await deps.getModel();
      const index = await deps.getWorkflowIndex();
      const snapshot = await buildValidationSnapshot(
        model,
        conventionsFromModel(model),
        index,
        deps.readWorkflowFile,
        deps.getProjectText(),
        options.input ?? {},
      );
      return jsonResult(snapshot);
    },
  });
}
