import { parseTree } from '../graph/csharp/parser';
import type { DrawnStep, RiskRule, RiskRuleId, RiskSpot } from './model';

import { RISK_RULES } from './riskCatalog';

export { RISK_RULES };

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

/**
 * A handler shape is `(object sender, SomeEventArgs e)`, which is what makes async void legitimate.
 *
 * WinUI raises its own result types to handlers as well, so a two-parameter `On*` method counts too:
 * an override of a framework lifecycle method and a callback raising a domain result are both
 * methods the framework calls, and neither can return `Task`.
 */
function looksLikeHandler(parameters: any, methodName: string): boolean {
  const list = named(parameters).filter((child: any) => child.type === 'parameter');
  if (list.length !== 2) {
    return false;
  }
  const typeOf = (parameter: any): string =>
    text(parameter.childForFieldName?.('type') ?? named(parameter)[0]).trim();
  const nameOf = (parameter: any): string =>
    text(parameter.childForFieldName?.('name') ?? '').trim();
  const [first, second] = list;
  const senderShaped = /^(object|object\?|System\.Object)$/.test(typeOf(first)) || nameOf(first) === 'sender';
  const eventArgsShaped = /EventArgs$/.test(typeOf(second));
  return (senderShaped && eventArgsShaped) || (senderShaped && /^On[A-Z]/.test(methodName));
}

/** The name an invocation calls: `Foo()` reads `Foo`, `x.Foo()` reads `Foo`. */
function calleeName(invocation: any): string {
  const fn = invocation.childForFieldName?.('function') ?? named(invocation)[0];
  if (!fn) {
    return '';
  }
  return fn.type === 'identifier'
    ? text(fn).trim()
    : text(fn.childForFieldName?.('name') ?? named(fn).at(-1)).trim();
}

/** The receiver a call is made on, when the callee is written `receiver.Name`. */
function calleeReceiver(invocation: any): any {
  const fn = invocation.childForFieldName?.('function') ?? named(invocation)[0];
  if (fn?.type !== 'member_access_expression' && fn?.type !== 'member_binding_expression') {
    return undefined;
  }
  return fn.childForFieldName?.('expression') ?? named(fn)[0];
}

/** True when anything inside this node is a comment, which is how a deliberate silence is stated. */
function containsComment(node: any): boolean {
  let found = false;
  walk(node, (current: any) => {
    if (current.type === 'comment') {
      found = true;
    }
  });
  return found;
}

/**
 * True when a comment sits immediately before this statement.
 *
 * A best-effort step is introduced by a comment that says so — `// Persisting is best-effort: …` —
 * and the comment is written above the `try`, not inside the empty `catch`. Reading only the catch
 * body would report a documented fallback as a swallowed failure.
 */
function hasLeadingComment(node: any): boolean {
  const parent = node?.parent;
  if (!parent) {
    return false;
  }
  const siblings = named(parent);
  const at = siblings.findIndex((entry: any) => entry.startIndex === node.startIndex);
  return at > 0 && siblings[at - 1].type === 'comment';
}

const LOOP_NODES = new Set(['for_statement', 'foreach_statement', 'while_statement', 'do_statement']);
const METHOD_BOUNDARIES = new Set([
  'method_declaration',
  'constructor_declaration',
  'local_function_statement',
  'class_declaration',
]);

/** True when the nearest enclosing statement of this node is a loop. */
function insideLoop(node: any): boolean {
  let parent = node?.parent;
  while (parent) {
    if (LOOP_NODES.has(parent.type)) {
      return true;
    }
    if (METHOD_BOUNDARIES.has(parent.type)) {
      return false;
    }
    parent = parent.parent;
  }
  return false;
}

/**
 * True when the block holding this `try` has a statement after it.
 *
 * That following statement is where a fallback lands — `catch (JsonException) { }` before
 * `return new HashSet<...>()` still defines the failure's outcome, so nothing disappears.
 */
function followedByStatement(tryStatement: any): boolean {
  let current = tryStatement;
  while (current?.parent) {
    const parent = current.parent;
    if (parent.type === 'block') {
      const siblings = named(parent);
      // Matched by position: each node handle the parser hands back is a fresh object, so identity
      // would never find the statement again.
      const at = siblings.findIndex((entry: any) => entry.startIndex === current.startIndex);
      if (at >= 0 && at < siblings.length - 1) {
        return true;
      }
    }
    if (METHOD_BOUNDARIES.has(parent.type)) {
      return false;
    }
    // A `try` inside an `if` inside a method still falls back at the method's next statement, so the
    // walk continues through the blocks that hold it rather than stopping at the first one.
    current = parent;
  }
  return false;
}

/** True when this node is written inside a `catch` block: a wrap-and-rethrow, not a leak. */
function insideCatch(node: any): boolean {
  let parent = node?.parent;
  while (parent) {
    if (parent.type === 'catch_clause') {
      return true;
    }
    if (METHOD_BOUNDARIES.has(parent.type)) {
      return false;
    }
    parent = parent.parent;
  }
  return false;
}

/** Exception types whose catch covers every throw. */
const BROAD_CATCH_TYPES = new Set(['Exception', 'SystemException', 'object', 'dynamic']);

const CANCELLATION_TYPES = new Set(['OperationCanceledException', 'TaskCanceledException']);

/**
 * True when a `try` does something with a failure: log it, return a result, assign a default.
 *
 * A `try` whose every catch only rethrows — or wraps and rethrows — normalises a failure rather than
 * handling it, so a throw its catches cannot name still leaves by design.
 */
function handlesErrors(tryStatement: any): boolean {
  for (const child of named(tryStatement)) {
    if (child.type !== 'catch_clause') {
      continue;
    }
    const block = named(child).find((entry: any) => entry.type === 'block');
    const statements = block ? named(block).filter((entry: any) => entry.type !== 'comment') : [];
    if (!(statements.length > 0 && statements.every((entry: any) => entry.type === 'throw_statement'))) {
      return true;
    }
  }
  return false;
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

function throwsNotImplemented(node: any): boolean {
  let found = false;
  walk(node, (current: any) => {
    if (current.type === 'object_creation_expression') {
      const type = text(current.childForFieldName?.('type') ?? named(current)[0]).trim();
      if (/NotImplementedException$/.test(type)) {
        found = true;
      }
    }
  });
  return found;
}

/**
 * A `TODO` that is the whole body: a stub waiting to be written.
 *
 * A `TODO` beside working code is a tracking note — the file already has a behaviour — so it is not
 * evidence that the step is unwritten.
 */
function stubTodo(body: any): boolean {
  if (!body) {
    return false;
  }
  let todo = false;
  let statements = 0;
  for (const child of named(body)) {
    if (child.type === 'comment') {
      todo = todo || /\bTODO\b/.test(text(child));
      continue;
    }
    statements += 1;
  }
  return todo && statements === 0;
}

/**
 * The one-way half of an `IValueConverter`.
 *
 * A one-way binding never calls `ConvertBack`, so throwing from it is the documented idiom rather
 * than an unwritten step; the same holds for a `Convert` that only a two-way binding reaches.
 */
function converterArm(node: any): boolean {
  const name = text(node.childForFieldName?.('name') ?? named(node)[0]).trim();
  if (name !== 'Convert' && name !== 'ConvertBack') {
    return false;
  }
  let parent = node.parent;
  while (parent && parent.type !== 'class_declaration') {
    parent = parent.parent;
  }
  return Boolean(parent) && declaredBases(parent).includes('IValueConverter');
}

/** The declared base types of a class, as their last segment, so `Windows.UI.Xaml.Window` reads `Window`. */
function declaredBases(node: any): string[] {
  const list = named(node).find((entry: any) => entry.type === 'base_list');
  if (!list) {
    return [];
  }
  return named(list).map((entry: any) => {
    const plain = text(entry).split('<')[0].trim();
    const cut = Math.max(plain.lastIndexOf('.'), plain.lastIndexOf('::'));
    return cut >= 0 ? plain.slice(cut + 1) : plain;
  });
}

function findingsIn(file: string, source: string, projectText: string | undefined): Finding[] {  const findings: Finding[] = [];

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
        const type = declaration
          ? text(declaration.childForFieldName?.('type') ?? named(declaration)[0])
            .trim().replace(/^(global::)?(System\.)?/, '')
          : '';

        if (declaration && block && named(block).filter((entry: any) => entry.type !== 'comment').length === 0) {
          // The failure has an outcome stated outside the block in each of these: a cancelled wait is
          // an expected end, a loop that tries the next candidate falls back, a best-effort step inside
          // another handler is already recovery, and a statement after the try is the declared default.
          const tryStatement = node.parent;
          const expected = CANCELLATION_TYPES.has(type)
            || insideLoop(node)
            || insideCatch(node)
            || followedByStatement(tryStatement)
            || containsComment(block)
            || hasLeadingComment(tryStatement);
          if (!expected) {
            findings.push({
              ruleId: 'workflow.swallowed-catch',
              line: lineOf(node),
              detail: 'This catch handles nothing, so the failure disappears here.',
            });
          }
        }

        // A catch that names no type but acts on the failure has said what it does with it. Only one
        // that does nothing at all — no statement, no comment — lets a bug pass as success.
        const silent = !block || named(block).every((entry: any) => entry.type === 'comment');
        if (!declaration && silent && !(block && containsComment(block))) {
          findings.push({
            ruleId: 'workflow.catch-all',
            line: lineOf(node),
            detail: 'This catch names no exception type and handles nothing, so any failure passes as success.',
          });
        }
        return;
      }

      if (node.type === 'expression_statement') {
        const only = named(node)[0];
        if (only?.type === 'invocation_expression') {
          const name = calleeName(only);
          // The tail of a fluent chain returns the builder, not a running task: the work happened in
          // the inner call, so `Setup(...).ReturnsAsync(x)` says nothing about awaiting.
          const fluent = calleeReceiver(only)?.type === 'invocation_expression';
          // A configuration extension can carry the bare name `Async` without returning a task —
          // Serilog's `configuration.WriteTo.Async(...)` returns the builder it is chained on. The
          // `*Async` suffix is the convention this rule keys on, and the bare name is not it.
          if (/Async$/.test(name) && name !== 'Async' && !fluent) {
            findings.push({
              ruleId: 'workflow.fire-and-forget',
              line: lineOf(only),
              detail: `${name} runs unawaited, so its failure has nowhere to go.`,
            });
          }
        }
        return;
      }

      if (node.type === 'method_declaration') {
        const name = text(node.childForFieldName?.('name') ?? named(node)[0]).trim();
        const returnsVoid = text(node.childForFieldName?.('returns') ?? named(node)[0]).trim() === 'void';
        const parameters = named(node).find((entry: any) => entry.type === 'parameter_list');
        const frameworkCall = hasModifier(node, 'override') || (parameters && looksLikeHandler(parameters, name));
        if (hasModifier(node, 'async') && returnsVoid && !frameworkCall) {
          findings.push({
            ruleId: 'workflow.async-void',
            line: lineOf(node),
            detail: 'This async method returns void and is not an event handler or framework override.',
          });
        }

        if (!converterArm(node)) {
          const body = node.childForFieldName?.('body') ?? node;
          if (throwsNotImplemented(body) || stubTodo(body)) {
            findings.push({
              ruleId: 'workflow.placeholder',
              line: lineOf(node),
              detail: 'This step is still a placeholder: it throws NotImplementedException or is an empty TODO stub.',
            });
          }
        }
        return;
      }

      if (node.type === 'throw_statement' || node.type === 'throw_expression') {
        const tryStatement = enclosingTry(node);
        if (!tryStatement) {
          return;
        }
        // A throw inside a catch is that handler wrapping the failure it caught, not one slipping past it.
        if (insideCatch(node) || !handlesErrors(tryStatement)) {
          return;
        }
        const thrown = named(node)[0];
        const thrownType = thrown ? text(thrown).replace(/^new\s+/, '').split(/[(\s]/)[0].trim() : '';
        const { typed, catchAll } = exceptionTypesOf(tryStatement);
        if (catchAll || thrownType === '') {
          return;
        }
        const bare = thrownType.replace(/^(global::)?(System\.)?/, '');
        const covered = typed.some((type) => type === bare || BROAD_CATCH_TYPES.has(type));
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

/** The line span each method, constructor and local function in a file occupies (FR-069). */
function methodSpans(source: string): { start: number; end: number }[] {
  const spans: { start: number; end: number }[] = [];
  let tree: any;
  try {
    tree = parseTree(source);
  } catch {
    return spans;
  }
  if (!tree?.rootNode) {
    return spans;
  }

  const visit = (node: any): void => {
    if (SPAN_NODES.has(node.type) && node.startPosition && node.endPosition) {
      spans.push({ start: node.startPosition.row + 1, end: node.endPosition.row + 1 });
    }
    for (const child of node.namedChildren ?? []) {
      visit(child);
    }
  };
  visit(tree.rootNode);
  return spans;
}

/** The node kinds that own a body, which is what a finding can belong to. */
const SPAN_NODES = new Set(['method_declaration', 'constructor_declaration', 'local_function_statement']);

/**
 * The drawn step that owns a finding, or `undefined` when no drawn method contains its line.
 *
 * A step belongs to a method, and the finding must be in that same method: the nearest line is not
 * evidence of that, which is why a finding in a method the sequence never draws is reported on its
 * own rather than pinned to a step it does not reach (FR-069, FR-070).
 */
function stepOwning(
  steps: DrawnStep[],
  file: string,
  line: number,
  spans: { start: number; end: number }[],
): DrawnStep | undefined {
  const span = spans.find((entry) => line >= entry.start && line <= entry.end);
  if (!span) {
    return undefined;
  }
  return steps.find(
    (step) => step.file === file && step.line >= span.start && step.line <= span.end,
  );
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
    if (findings.length === 0) {
      continue;
    }
    const spans = methodSpans(source);
    for (const finding of findings) {
      if (!RULE_BY_ID.has(finding.ruleId)) {
        continue;
      }
      const step = stepOwning(steps, file, finding.line, spans);
      const key = `${finding.ruleId}:${step ? step.id : `${file}:${finding.line}`}`;
      if (seen.has(key)) {
        continue;
      }
      seen.add(key);
      spots.push({
        ruleId: finding.ruleId,
        subject: finding.subject ?? ruleSubject(finding.ruleId),
        ...(step ? { stepId: step.id } : {}),
        file,
        line: finding.line,
        detail: finding.detail,
      });
      if (step && !step.riskIds.includes(finding.ruleId)) {
        step.riskIds.push(finding.ruleId);
      }
    }
  }

  return spots;
}

function ruleSubject(ruleId: RiskRuleId): string | undefined {
  return RULE_BY_ID.get(ruleId)?.subject;
}
