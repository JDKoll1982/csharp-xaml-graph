/**
 * Per-file workflow detail: walks one parsed C# file and turns each attributable method,
 * constructor, property accessor and local function into a `MethodDetail` whose `body` is the
 * ordered `BodyNode[]` the walk will follow. Imports nothing from `vscode`; like the rest of
 * `src/workflow/`, it is headless.
 */

import { normalizeTypeText, parseTree } from '../graph/csharp/parser';
import type {
  Arm,
  BodyNode,
  Fork,
  Loop,
  LoopKind,
  MethodDetail,
  SequenceDetail,
  Step,
  Subscribe,
  Try,
} from './model';

/** The member a body's steps are attributed to. */
interface BodyContext {
  ownerType: string;
  ownerMethod: string;
  ownerLine: number;
  file: string;
}

function lineOf(node: any): number {
  return node?.startPosition ? node.startPosition.row + 1 : 1;
}

function named(node: any): any[] {
  return node?.namedChildren ? node.namedChildren.filter(Boolean) : [];
}

function text(node: any): string {
  return node ? String(node.text) : '';
}

function isTypeDeclaration(nodeType: string): boolean {
  return nodeType === 'class_declaration'
    || nodeType === 'record_declaration'
    || nodeType === 'struct_declaration'
    || nodeType === 'interface_declaration'
    || nodeType === 'enum_declaration';
}

/** The block or arrow body of a method-like member; `get;` accessors have neither. */
function memberBody(member: any): any {
  return member?.childForFieldName?.('body')
    ?? named(member).find((child: any) => child.type === 'block' || child.type === 'arrow_expression_clause');
}

/** Pre-order walk that never descends into a local function, whose calls belong to its own detail. */
function walkForSteps(node: any, visit: (current: any) => void): void {
  if (!node) {
    return;
  }
  if (node.type === 'local_function_statement') {
    return;
  }
  visit(node);
  for (const child of named(node)) {
    walkForSteps(child, visit);
  }
}

/** Pre-order walk over every node, used to find nested local functions. */
function walkAll(node: any, visit: (current: any) => void): void {
  if (!node) {
    return;
  }
  visit(node);
  for (const child of named(node)) {
    walkAll(child, visit);
  }
}

/**
 * The name a call invokes and the receiver it is made on, or null when the invocation's function is
 * not a callable name.
 *
 * `a?.GetType()` is an `invocation_expression` whose function is a `conditional_access_expression`
 * wrapping the whole expression before the `?.`, so reading its text yields
 * `_p ?? Frame.Content?.GetType`. Only the member binding names the method; anything else is not a
 * call this walk can follow.
 */
function calleeOf(fn: any): { name: string; receiver: string } | null {
  if (!fn) {
    return null;
  }
  const nameOfNode = (node: any): string => (node?.type === 'generic_name'
    ? text(node.childForFieldName?.('name') ?? named(node)[0])
    : text(node)).trim();

  switch (fn.type) {
    case 'identifier':
      return { name: text(fn).trim(), receiver: '' };
    case 'generic_name':
      return { name: nameOfNode(fn), receiver: '' };
    case 'member_access_expression':
    case 'member_binding_expression': {
      const receiver = text(fn.childForFieldName?.('expression') ?? named(fn)[0]).trim();
      const nameNode = fn.childForFieldName?.('name') ?? named(fn)[named(fn).length - 1];
      return { name: nameOfNode(nameNode), receiver };
    }
    case 'conditional_access_expression': {
      const binding = named(fn).find((child: any) => child.type === 'member_binding_expression');
      if (!binding) {
        return null;
      }
      const nameNode = named(binding).find((child: any) =>
        child.type === 'identifier' || child.type === 'generic_name');
      const receiverNode = named(fn).find((child: any) => child.type !== 'member_binding_expression');
      return { name: nameOfNode(nameNode), receiver: text(receiverNode).trim() };
    }
    default:
      return null;
  }
}

function stepFromInvocation(current: any, ctx: BodyContext): Step | undefined {
  const fn = current.childForFieldName?.('function') ?? named(current)[0];
  const callee = calleeOf(fn);
  if (!callee || !callee.name) {
    return undefined;
  }
  // `nameof(x)` is a language keyword with a call's syntax; nothing runs.
  if (callee.name === 'nameof') {
    return undefined;
  }

  return {
    call: {
      ownerType: ctx.ownerType,
      ownerMethod: ctx.ownerMethod,
      ownerLine: ctx.ownerLine,
      receiver: callee.receiver,
      name: callee.name,
      line: lineOf(current),
      file: ctx.file,
      site: callee.receiver ? 'call' : 'invoke',
    },
  };
}

function stepFromCreation(current: any, ctx: BodyContext): Step | undefined {
  const typeNode = current.childForFieldName?.('type') ?? named(current)[0];
  const typeName = normalizeTypeText(text(typeNode));
  if (!typeName) {
    return undefined;
  }
  return {
    call: {
      ownerType: ctx.ownerType,
      ownerMethod: ctx.ownerMethod,
      ownerLine: ctx.ownerLine,
      receiver: '',
      name: typeName,
      line: lineOf(current),
      file: ctx.file,
      site: 'create',
    },
  };
}

function subscribeFrom(assignment: any): Subscribe {
  const left = assignment.childForFieldName?.('left') ?? named(assignment)[0];
  return {
    line: lineOf(assignment),
    event: text(left).trim(),
    handler: text(assignment.childForFieldName?.('right') ?? named(assignment)[1]).trim(),
  };
}

/** Steps for every invocation, creation and `+=` subscription inside one non-construct statement. */
function collectSteps(node: any, ctx: BodyContext): BodyNode[] {
  const out: BodyNode[] = [];
  walkForSteps(node, (current: any) => {
    if (current.type === 'invocation_expression') {
      const step = stepFromInvocation(current, ctx);
      if (step) {
        out.push(step);
      }
      return;
    }
    if (current.type === 'object_creation_expression') {
      const step = stepFromCreation(current, ctx);
      if (step) {
        out.push(step);
      }
      return;
    }
    if (current.type === 'assignment_expression') {
      const operator = current.childForFieldName?.('operator');
      if (operator && text(operator) === '+=') {
        const left = current.childForFieldName?.('left') ?? named(current)[0];
        if (left && left.type === 'member_access_expression') {
          out.push(subscribeFrom(current));
        }
      }
    }
  });
  return out;
}

function statementsOf(bodyNode: any): any[] {
  if (!bodyNode) {
    return [];
  }
  if (bodyNode.type === 'block') {
    return named(bodyNode);
  }
  return [bodyNode];
}

/** An arm rejoins unless it ends in `return`, `throw`, or a `break` out of a non-switch construct. */
function rejoinsOfStatements(statements: any[], armKind: 'if' | 'switch' | 'catch'): boolean {
  const last = statements[statements.length - 1];
  if (!last) {
    return true;
  }
  if (last.type === 'return_statement' || last.type === 'throw_statement') {
    return false;
  }
  if (last.type === 'break_statement') {
    // A switch arm's break exits the switch, so the spine resumes after it; any other arm's
    // break leaves an enclosing loop or switch and never reaches the construct's successor.
    return armKind === 'switch';
  }
  return true;
}

function walkStatement(statement: any, ctx: BodyContext): BodyNode[] {
  switch (statement.type) {
    case 'if_statement':
      return [forkFromIf(statement, ctx)];
    case 'switch_statement':
      return [forkFromSwitch(statement, ctx)];
    case 'try_statement':
      return [tryFrom(statement, ctx)];
    case 'for_statement':
    case 'foreach_statement':
    case 'while_statement':
    case 'do_statement':
      return [loopFrom(statement, ctx)];
    case 'local_function_statement':
      return [];
    case 'block':
      return walkBody(statement, ctx);
    default:
      return collectSteps(statement, ctx);
  }
}

function walkStatements(statements: any[], ctx: BodyContext): BodyNode[] {
  const out: BodyNode[] = [];
  for (const statement of statements) {
    out.push(...walkStatement(statement, ctx));
  }
  return out;
}

function walkBody(bodyNode: any, ctx: BodyContext): BodyNode[] {
  if (!bodyNode) {
    return [];
  }
  if (bodyNode.type === 'block') {
    return walkStatements(named(bodyNode), ctx);
  }
  return walkStatement(bodyNode, ctx);
}

function forkFromIf(node: any, ctx: BodyContext): Fork {
  const condition = node.childForFieldName?.('condition');
  const guard = text(condition).trim() || 'true';
  const consequence = node.childForFieldName?.('consequence');
  const alternative = node.childForFieldName?.('alternative');

  const arms: Arm[] = [
    {
      label: guard,
      nodes: walkBody(consequence, ctx),
      rejoins: rejoinsOfStatements(statementsOf(consequence), 'if'),
    },
  ];

  if (alternative) {
    if (alternative.type === 'if_statement') {
      arms.push({
        label: 'else',
        nodes: [forkFromIf(alternative, ctx)],
        rejoins: rejoinsOfStatements(statementsOf(alternative), 'if'),
      });
    } else {
      arms.push({
        label: 'else',
        nodes: walkBody(alternative, ctx),
        rejoins: rejoinsOfStatements(statementsOf(alternative), 'if'),
      });
    }
  }

  return { kind: 'if', line: lineOf(node), guard, arms };
}

function isCasePattern(node: any): boolean {
  return typeof node?.type === 'string' && node.type.endsWith('_pattern');
}

function forkFromSwitch(node: any, ctx: BodyContext): Fork {
  const guard = text(node.childForFieldName?.('value')).trim();
  const body = node.childForFieldName?.('body');
  const arms: Arm[] = [];

  for (const section of named(body)) {
    if (section.type !== 'switch_section') {
      continue;
    }

    const labels: string[] = [];
    let whenText = '';
    const statements: any[] = [];
    for (const child of named(section)) {
      if (isCasePattern(child)) {
        labels.push(text(child).trim());
      } else if (child.type === 'when_clause') {
        whenText = text(child).trim();
      } else {
        statements.push(child);
      }
    }

    const label = labels.length === 0
      ? 'default'
      : labels.join(', ') + (whenText ? ` ${whenText}` : '');

    arms.push({
      label,
      nodes: walkStatements(statements, ctx),
      rejoins: rejoinsOfStatements(statements, 'switch'),
    });
  }

  return { kind: 'switch', line: lineOf(node), guard, arms };
}

function tryFrom(node: any, ctx: BodyContext): Try {
  const body = node.childForFieldName?.('body');
  const catches: Arm[] = [];
  let finallyBody: BodyNode[] | undefined;

  for (const child of named(node)) {
    if (child.type === 'catch_clause') {
      catches.push(catchArm(child, ctx));
    } else if (child.type === 'finally_clause') {
      const block = child.childForFieldName?.('body')
        ?? named(child).find((inner: any) => inner.type === 'block' || inner.type === 'arrow_expression_clause');
      finallyBody = walkBody(block, ctx);
    }
  }

  return { line: lineOf(node), body: walkBody(body, ctx), catches, finallyBody };
}

function catchArm(node: any, ctx: BodyContext): Arm {
  const declaration = named(node).find((child: any) => child.type === 'catch_declaration');
  const filter = named(node).find((child: any) => child.type === 'catch_filter_clause');
  const body = node.childForFieldName?.('body');

  let label = declaration
    ? text(declaration.childForFieldName?.('type')).trim()
    : '';
  if (filter) {
    const expression = named(filter)[0];
    const filterText = expression ? text(expression).trim() : '';
    label = label ? `${label} when ${filterText}` : `when ${filterText}`;
  }
  if (!label) {
    label = 'catch';
  }

  return {
    label,
    nodes: walkBody(body, ctx),
    rejoins: rejoinsOfStatements(statementsOf(body), 'catch'),
  };
}

const LOOP_KINDS: Record<string, LoopKind> = {
  for_statement: 'for',
  foreach_statement: 'foreach',
  while_statement: 'while',
  do_statement: 'do',
};

function loopFrom(node: any, ctx: BodyContext): Loop {
  return {
    line: lineOf(node),
    kind: LOOP_KINDS[node.type],
    body: walkBody(node.childForFieldName?.('body'), ctx),
  };
}

function contextFor(typeFullName: string, method: string, ownerLine: number, file: string): BodyContext {
  return { ownerType: typeFullName, ownerMethod: method, ownerLine, file };
}

/** Local functions declared anywhere inside a member body, attributed to the enclosing type. */
function collectLocalFunctions(bodyNode: any, typeFullName: string, file: string): MethodDetail[] {
  const out: MethodDetail[] = [];
  walkAll(bodyNode, (current: any) => {
    if (current.type !== 'local_function_statement') {
      return;
    }
    const name = text(
      current.childForFieldName?.('name')
        ?? named(current).find((child: any) => child.type === 'identifier'),
    ).trim();
    const body = memberBody(current);
    out.push({
      key: { type: typeFullName, method: name },
      file,
      line: lineOf(current),
      body: body
        ? walkBody(body, contextFor(typeFullName, name, lineOf(current), file))
        : [],
    });
  });
  return out;
}

function memberName(member: any): string {
  return text(
    member.childForFieldName?.('name')
      ?? named(member).find((child: any) => child.type === 'identifier'),
  ).trim();
}

function accessorKind(accessor: any): string | undefined {
  const match = text(accessor).trim().match(/^(\w+)/);
  const kind = match?.[1];
  return kind === 'get' || kind === 'set' || kind === 'init' ? kind : undefined;
}

function readPropertyAccessors(member: any, typeFullName: string, file: string): MethodDetail[] {
  const out: MethodDetail[] = [];
  const propertyName = memberName(member);
  const accessors = member.childForFieldName?.('accessors');

  if (accessors) {
    for (const accessor of named(accessors)) {
      if (accessor.type !== 'accessor_declaration') {
        continue;
      }
      const kind = accessorKind(accessor);
      if (!kind) {
        continue;
      }
      const body = memberBody(accessor);
      if (!body) {
        continue;
      }
      const method = `${kind}_${propertyName}`;
      out.push({
        key: { type: typeFullName, method },
        file,
        line: lineOf(accessor),
        body: walkBody(body, contextFor(typeFullName, method, lineOf(accessor), file)),
      });
      out.push(...collectLocalFunctions(body, typeFullName, file));
    }
    return out;
  }

  // An expression-bodied property is a getter: `public string Name => _name;`.
  const value = member.childForFieldName?.('value');
  if (value) {
    const method = `get_${propertyName}`;
    out.push({
      key: { type: typeFullName, method },
      file,
      line: lineOf(member),
      body: walkBody(value, contextFor(typeFullName, method, lineOf(member), file)),
    });
    out.push(...collectLocalFunctions(value, typeFullName, file));
  }
  return out;
}

function readTypeMembers(body: any, typeFullName: string, file: string): MethodDetail[] {
  const out: MethodDetail[] = [];
  if (!body) {
    return out;
  }

  for (const member of named(body)) {
    switch (member.type) {
      case 'method_declaration': {
        const method = memberName(member);
        const memberBodyNode = memberBody(member);
        out.push({
          key: { type: typeFullName, method },
          file,
          line: lineOf(member),
          body: memberBodyNode
            ? walkBody(memberBodyNode, contextFor(typeFullName, method, lineOf(member), file))
            : [],
        });
        if (memberBodyNode) {
          out.push(...collectLocalFunctions(memberBodyNode, typeFullName, file));
        }
        break;
      }

      case 'constructor_declaration': {
        const memberBodyNode = memberBody(member);
        out.push({
          key: { type: typeFullName, method: 'ctor' },
          file,
          line: lineOf(member),
          body: memberBodyNode
            ? walkBody(memberBodyNode, contextFor(typeFullName, 'ctor', lineOf(member), file))
            : [],
        });
        if (memberBodyNode) {
          out.push(...collectLocalFunctions(memberBodyNode, typeFullName, file));
        }
        break;
      }

      case 'property_declaration': {
        out.push(...readPropertyAccessors(member, typeFullName, file));
        break;
      }

      default:
        break;
    }
  }

  return out;
}

/**
 * Walks a compilation unit's declarations, carrying the namespace and outer-type prefix exactly as
 * the C# parser does, and collects the attributable members of every type.
 */
function collectDeclarations(children: any[], prefix: string, file: string): MethodDetail[] {
  let scope = prefix;
  const out: MethodDetail[] = [];

  for (const child of children) {
    if (!child) {
      continue;
    }

    if (child.type === 'file_scoped_namespace_declaration') {
      const name = text(child.childForFieldName?.('name') ?? named(child)[0]).trim();
      if (name) {
        scope = scope ? `${scope}.${name}` : name;
      }
      continue;
    }

    if (child.type === 'namespace_declaration') {
      const name = text(child.childForFieldName?.('name') ?? named(child)[0]).trim();
      const combined = scope && name ? `${scope}.${name}` : (name || scope);
      const body = child.childForFieldName?.('body')
        ?? named(child).find((inner: any) => inner.type === 'declaration_list');
      out.push(...collectDeclarations(named(body), combined, file));
      continue;
    }

    if (isTypeDeclaration(child.type)) {
      const nameNode = child.childForFieldName?.('name')
        ?? named(child).find((inner: any) => inner.type === 'identifier');
      const name = text(nameNode).trim();
      if (!name) {
        continue;
      }
      const fullName = scope ? `${scope}.${name}` : name;
      const body = child.childForFieldName?.('body')
        ?? named(child).find((inner: any) => inner.type === 'declaration_list');
      out.push(...readTypeMembers(body, fullName, file));

      const nested = named(body).filter((inner: any) => isTypeDeclaration(inner.type));
      if (nested.length > 0) {
        out.push(...collectDeclarations(nested, fullName, file));
      }
      continue;
    }

    out.push(...collectDeclarations(named(child), scope, file));
  }

  return out;
}

/** Parses one C# file into the ordered `MethodDetail[]` a sequence walk reads. */
export function parseFileDetail(relativePath: string, source: string): SequenceDetail {
  const tree = parseTree(source);
  try {
    return collectDeclarations(named(tree.rootNode), '', relativePath);
  } finally {
    tree.delete();
  }
}
