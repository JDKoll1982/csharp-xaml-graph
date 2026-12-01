import { parseTree } from '../graph/csharp/parser';
import type { DrawnStep, RiskRule, RiskRuleId, RiskSpot } from './model';

/**
 * The seven risk rules. They copy the convention catalogue's shape on purpose, so a reader meets one
 * family of rules rather than two, and every entry carries the document it rests on.
 */
export const RISK_RULES: RiskRule[] = [
  {
    id: 'workflow.swallowed-catch',
    title: 'A catch that does nothing hides the failure',
    category: 'project',
    severity: 'high',
    statement: 'A catch clause that handles nothing lets a failure pass as success.',
    location: 'the catch clause',
    sources: [{
      publisher: 'Microsoft Learn',
      title: 'Best practices for exceptions',
      url: 'https://learn.microsoft.com/dotnet/standard/exceptions/best-practices-for-exceptions',
      quote: 'Catch only the exceptions that you can handle, and handle them.',
    }],
    measure: 'A catch clause whose body declares no statement.',
  },
  {
    id: 'workflow.catch-all',
    title: 'A catch with no type catches everything',
    category: 'project',
    severity: 'high',
    statement: 'A catch clause with no exception type also catches the failures nobody meant to handle.',
    location: 'the catch clause',
    sources: [{
      publisher: 'Microsoft Learn',
      title: 'CA1031: Do not catch general exception types',
      url: 'https://learn.microsoft.com/dotnet/fundamentals/code-analysis/quality-rules/ca1031',
      quote: 'Do not catch System.Exception or System.SystemException.',
    }],
    measure: 'A catch clause without an exception type.',
  },
  {
    id: 'workflow.fire-and-forget',
    title: 'An async call that is never awaited',
    category: 'async',
    severity: 'medium',
    statement: 'Calling an async method without awaiting it leaves its failure nowhere to go.',
    location: 'the unawaited call',
    sources: [{
      publisher: 'Microsoft Learn',
      title: 'Asynchronous programming with async and await',
      url: 'https://learn.microsoft.com/dotnet/csharp/asynchronous-programming/',
      quote: 'If the method that calls an async method does not await it, the call returns before the work finishes.',
    }],
    measure: 'An expression statement whose call targets a name ending in Async.',
  },
  {
    id: 'workflow.async-void',
    title: 'async void outside an event handler',
    category: 'async',
    severity: 'high',
    statement: 'An async void method that is not an event handler cannot be awaited or observed.',
    location: 'the method declaration',
    sources: [{
      publisher: 'Microsoft Learn',
      title: 'Async return types',
      url: 'https://learn.microsoft.com/dotnet/csharp/asynchronous-programming/async-return-types',
      quote: 'Async methods that return void are intended for event handlers.',
    }],
    measure: 'A method that is async, returns void, and does not take the (object, EventArgs) handler shape.',
  },
  {
    id: 'workflow.uncovered-throw',
    title: 'A throw the enclosing try cannot catch',
    category: 'project',
    severity: 'medium',
    statement: 'A throw inside a try whose catches cannot cover that exception escapes the sequence.',
    location: 'the throw statement',
    sources: [{
      publisher: 'Microsoft Learn',
      title: 'Exception handling',
      url: 'https://learn.microsoft.com/dotnet/csharp/fundamentals/exceptions/exception-handling',
      quote: 'A catch block handles the exception it names, or a type it derives from.',
    }],
    measure: 'A throw whose type no catch on the enclosing try names, with no catch-all present.',
  },
  {
    id: 'workflow.placeholder',
    title: 'A step that is still a placeholder',
    category: 'project',
    severity: 'high',
    statement: 'A step that throws NotImplementedException or carries a TODO has not been written yet.',
    location: 'the placeholder statement',
    sources: [{
      publisher: 'Microsoft Learn',
      title: 'NotImplementedException Class',
      url: 'https://learn.microsoft.com/dotnet/api/system.notimplementedexception',
      quote: 'The exception that is thrown when a requested method or operation is not implemented.',
    }],
    measure: 'A NotImplementedException creation, or a TODO comment, inside a method on the sequence.',
  },
  {
    id: 'workflow.unenforced-convention',
    title: 'A documented convention nothing enforces',
    category: 'project',
    severity: 'medium',
    statement: 'The repository documents a convention that the code on this sequence does not follow.',
    location: 'the file the convention is judged on',
    sources: [{
      publisher: 'Microsoft Learn',
      title: 'Nullable reference types',
      url: 'https://learn.microsoft.com/dotnet/csharp/nullable-references',
      quote: 'Nullable annotations describe which values may be null.',
    }],
    measure: 'A credential-shaped path, a thick code-behind, or a project with nullable disabled.',
    subject: 'project.nullable-enabled',
  },
];

const RULE_BY_ID = new Map<RiskRuleId, RiskRule>(RISK_RULES.map((rule) => [rule.id, rule]));

/** What one file's scan found, before it is tied to a drawn step. */
interface Finding {
  ruleId: RiskRuleId;
  line: number;
  detail: string;
  subject?: string;
}

function named(node: any): any[] {
  return node?.namedChildren ?? [];
}

function text(node: any): string {
  return node?.text ?? '';
}

function lineOf(node: any): number {
  return (node?.startPosition?.row ?? 0) + 1;
}

function walk(node: any, visit: (current: any) => void): void {
  if (!node) {
    return;
  }
  visit(node);
  for (const child of named(node)) {
    walk(child, visit);
  }
}

function hasModifier(node: any, keyword: string): boolean {
  return named(node).some(
    (child: any) => child.type === 'modifier' && text(child).trim() === keyword,
  );
}

/** A handler shape is `(object sender, SomeEventArgs e)`, which is what makes async void legitimate. */
function looksLikeHandler(parameters: any): boolean {
  const list = named(parameters).filter((child: any) => child.type === 'parameter');
  if (list.length !== 2) {
    return false;
  }
  return list.some((parameter: any) => /EventArgs\s*$/.test(text(parameter.childForFieldName?.('type') ?? named(parameter)[0]).trim()));
}

function exceptionTypesOf(tryStatement: any): { typed: string[]; catchAll: boolean } {
  const typed: string[] = [];
  let catchAll = false;
  for (const child of named(tryStatement)) {
    if (child.type !== 'catch_clause') {
      continue;
    }
    const declaration = named(child).find((entry: any) => entry.type === 'catch_declaration');
    if (!declaration) {
      catchAll = true;
      continue;
    }
    const type = text(declaration.childForFieldName?.('type') ?? named(declaration)[0]).trim();
    typed.push(type.replace(/^(global::)?(System\.)?/, ''));
  }
  return { typed, catchAll };
}

function enclosingTry(node: any): any {
  let parent = node?.parent;
  while (parent) {
    if (parent.type === 'try_statement') {
      return parent;
    }
    parent = parent.parent;
  }
  return undefined;
}

function containsNotImplemented(node: any): boolean {
  let found = false;
  walk(node, (current: any) => {
    if (current.type === 'object_creation_expression') {
      const type = text(current.childForFieldName?.('type') ?? named(current)[0]).trim();
      if (/NotImplementedException$/.test(type)) {
        found = true;
      }
    }
    if (current.type === 'comment' && /\bTODO\b/.test(text(current))) {
      found = true;
    }
  });
  return found;
}

function findingsIn(file: string, source: string, projectText: string | undefined): Finding[] {
  const findings: Finding[] = [];

  if (/(credential|secret|password)s?\./i.test(file)) {
    findings.push({
      ruleId: 'workflow.unenforced-convention',
      line: 1,
      detail: `This file sits on a credential-shaped path (${file}).`,
      subject: 'data.no-credentials',
    });
  }

  if (projectText !== undefined) {
    const enabled = /<Nullable>\s*enable\s*<\/Nullable>/i.test(projectText);
    if (!enabled) {
      findings.push({
        ruleId: 'workflow.unenforced-convention',
        line: 1,
        detail: 'The project does not enable nullable reference types.',
        subject: 'project.nullable-enabled',
      });
    }
  }

  let tree: any;
  try {
    tree = parseTree(source);
  } catch {
    return findings;
  }

  try {
    walk(tree.rootNode, (node: any) => {
      if (node.type === 'catch_clause') {
        const declaration = named(node).find((entry: any) => entry.type === 'catch_declaration');
        const block = named(node).find((entry: any) => entry.type === 'block');
        if (declaration && block && named(block).length === 0) {
          findings.push({
            ruleId: 'workflow.swallowed-catch',
            line: lineOf(node),
            detail: 'This catch handles nothing, so the failure disappears here.',
          });
        }
        if (!declaration) {
          findings.push({
            ruleId: 'workflow.catch-all',
            line: lineOf(node),
            detail: 'This catch names no exception type, so it catches everything.',
          });
        }
        return;
      }

      if (node.type === 'expression_statement') {
        const only = named(node)[0];
        if (only?.type === 'invocation_expression') {
          const fn = only.childForFieldName?.('function') ?? named(only)[0];
          const name = fn
            ? fn.type === 'identifier'
              ? text(fn).trim()
              : text(fn.childForFieldName?.('name') ?? named(fn).at(-1)).trim()
            : '';
          if (/Async$/.test(name)) {
            findings.push({
              ruleId: 'workflow.fire-and-forget',
              line: lineOf(only),
              detail: `${name} runs unawaited, so its failure has nowhere to go.`,
            });
          }
        }
        return;
      }

      if (node.type === 'class_declaration') {
        const name = text(node.childForFieldName?.('name') ?? named(node)[0]).trim();
        if (/(Page|Window|UserControl)$/.test(name)) {
          let statements = 0;
          walk(node.childForFieldName?.('body') ?? node, (inner: any) => {
            if (inner.type === 'expression_statement') {
              statements += 1;
            }
          });
          if (statements > 30) {
            findings.push({
              ruleId: 'workflow.unenforced-convention',
              line: lineOf(node),
              detail: `${name} code-behind holds ${statements} statements; the repository's convention keeps page logic in a view model.`,
              subject: 'mvvm.thin-codebehind',
            });
          }
        }
        return;
      }

      if (node.type === 'method_declaration') {
        const returnsVoid = text(node.childForFieldName?.('returns') ?? named(node)[0]).trim() === 'void';
        const parameters = named(node).find((entry: any) => entry.type === 'parameter_list');
        if (hasModifier(node, 'async') && returnsVoid && !(parameters && looksLikeHandler(parameters))) {
          findings.push({
            ruleId: 'workflow.async-void',
            line: lineOf(node),
            detail: 'This async method returns void and is not an event handler.',
          });
        }
        if (containsNotImplemented(node.childForFieldName?.('body') ?? node)) {
          findings.push({
            ruleId: 'workflow.placeholder',
            line: lineOf(node),
            detail: 'This step is still a placeholder: it throws NotImplementedException or carries a TODO.',
          });
        }
        return;
      }

      if (node.type === 'throw_statement' || node.type === 'throw_expression') {
        const tryStatement = enclosingTry(node);
        if (!tryStatement) {
          return;
        }
        const thrown = named(node)[0];
        const thrownType = thrown ? text(thrown).replace(/^new\s+/, '').split(/[(\s]/)[0].trim() : '';
        const { typed, catchAll } = exceptionTypesOf(tryStatement);
        if (catchAll || thrownType === '') {
          return;
        }
        const covered = typed.some((type) => type === thrownType.replace(/^(global::)?(System\.)?/, ''));
        if (!covered) {
          findings.push({
            ruleId: 'workflow.uncovered-throw',
            line: lineOf(node),
            detail: `This throws ${thrownType}, which no catch on the enclosing try names.`,
          });
        }
      }
    });
  } finally {
    tree?.delete?.();
  }

  return findings;
}

/** The drawn step nearest a finding in the same file, or `undefined` when the file draws nothing. */
function nearestStep(steps: DrawnStep[], file: string, line: number): DrawnStep | undefined {
  let best: DrawnStep | undefined;
  let distance = Number.POSITIVE_INFINITY;
  for (const step of steps) {
    if (step.file !== file) {
      continue;
    }
    const gap = Math.abs(step.line - line);
    if (gap < distance) {
      best = step;
      distance = gap;
    }
  }
  return best;
}

/**
 * Evaluates the seven rules over the sources a sequence touched, and ties each finding to the step a
 * reader would look at. One spot per rule and step.
 */
export function evaluateRisks(
  steps: DrawnStep[],
  sources: Map<string, string>,
  projectText?: string,
): RiskSpot[] {
  const spots: RiskSpot[] = [];
  const seen = new Set<string>();

  for (const [file, source] of sources) {
    const findings = findingsIn(file, source, projectText);
    for (const finding of findings) {
      if (!RULE_BY_ID.has(finding.ruleId)) {
        continue;
      }
      const step = nearestStep(steps, file, finding.line);
      if (!step) {
        continue;
      }
      const key = `${finding.ruleId}:${step.id}`;
      if (seen.has(key)) {
        continue;
      }
      seen.add(key);
      spots.push({
        ruleId: finding.ruleId,
        subject: finding.subject ?? ruleSubject(finding.ruleId),
        stepId: step.id,
        file,
        line: finding.line,
        detail: finding.detail,
      });
      if (!step.riskIds.includes(finding.ruleId)) {
        step.riskIds.push(finding.ruleId);
      }
    }
  }

  return spots;
}

function ruleSubject(ruleId: RiskRuleId): string | undefined {
  return RULE_BY_ID.get(ruleId)?.subject;
}
