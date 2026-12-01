import type { RiskRule } from './model';

/**
 * The seven risk rules, as data.
 *
 * The catalogue lives apart from the rules' detectors so the export and query layers can name a
 * rule's title and severity without loading the C# parser.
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
    measure: 'A catch clause whose body declares no statement, where the failure has no outcome outside it:'
      + ' no cancellation, no enclosing loop or handler, and nothing after the try.',
  },
  {
    id: 'workflow.catch-all',
    title: 'A catch with no type catches everything',
    category: 'project',
    severity: 'high',
    statement: 'A catch clause that names no exception type and does nothing lets every failure,'
      + ' including a bug, pass as success with nothing recorded.',
    location: 'the catch clause',
    sources: [{
      publisher: 'Microsoft Learn',
      title: 'CA1031: Do not catch general exception types',
      url: 'https://learn.microsoft.com/dotnet/fundamentals/code-analysis/quality-rules/ca1031',
      quote: 'Do not catch System.Exception or System.SystemException.',
    }],
    measure: 'A catch clause with no exception type whose body holds neither a statement nor a comment.',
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
    measure: 'An expression statement whose call targets a name ending in Async, other than the tail of a'
      + ' fluent chain whose inner call did the work.',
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
    measure: 'A method that is async, returns void, is not a framework override, and does not take the'
      + ' (object sender, event args) handler shape.',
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
    measure: 'A throw outside any catch, in a try whose catches do more than rethrow, whose type no catch'
      + ' on that try names or covers.',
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
    measure: 'A NotImplementedException creation, or a TODO comment that is the method body\'s only content,'
      + ' outside the one-way arm of an IValueConverter.',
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
    measure: 'A credential-shaped path, or a project with nullable disabled. Code-behind thickness is not'
      + ' judged here: the Conventions feature owns that subject, and a statement count cannot tell'
      + ' control-tree work from logic that could move to a view model.',
    subject: 'project.nullable-enabled',
  },
];

