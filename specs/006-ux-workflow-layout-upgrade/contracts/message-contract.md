# Message Contract: UX and Workflow-Layout Upgrade

Both webviews talk to the extension host over the existing `postMessage` channel. This contract pins
the message names, payload fields and ordering rules the pages and their hosts code against. The
control ids, labels and keys the same pages expose are pinned in `ui-contract.md`.

Every message below is exercisable without a live editor: the page side runs under Vitest with the
doubles in `test/support/vscode.ts`, and the host side runs with that module aliased in place of
`vscode`.

## 1. Existing messages (unchanged)

These keep their names, shapes and behaviour; the feature only adds to them.

| Panel | Direction | Type | Purpose |
| --- | --- | --- | --- |
| Graph | page → host | `ready` | page is mounted; host pushes settings and any model |
| Graph | page → host | `reanalyze` | re-run the analysis |
| Graph | page → host | `profile` | run the existing `csharpXamlGraph.profile.refresh` command |
| Graph | page → host | `export` | write the report the page built |
| Graph | page → host | `reveal` | open a file at a line |
| Graph | page → host | `copy` | write text to the clipboard |
| Graph | page → host | `diagnostics` | canvas facts for the debug report |
| Graph | page → host | `notice` | show an information message |
| Graph | host → page | `settings` | the graph settings |
| Graph | host → page | `progress` | analysis progress |
| Graph | host → page | `model` | the analysed graph |
| Graph | host → page | `error` | analysis failure text |
| Graph | host → page | `requestExport` | open the export dialog |
| Graph | host → page | `requestDiagnostics` | collect canvas facts |
| Graph | host → page | `request` | apply a `GraphRequest` focus/scope |
| Workflows | page → host | `ready` | page is mounted |
| Workflows | page → host | `select` | a record id the page selected |
| Workflows | page → host | `reanalyze` | re-read the analysed folder |
| Workflows | page → host | `export` | write the drawing, decisions or risks |
| Workflows | page → host | `reveal` | open a file at a line |
| Workflows | host → page | `state` | folder, build time, and the entry-point tree |
| Workflows | host → page | `sequence` | the drawn sequence |
| Workflows | host → page | `error` | failure text |

## 2. New messages

All are additive. A receiver that does not recognise a `type` ignores it and does not throw, matching
the existing `switch` with a no-op default.

### 2.1 `sync` — page → host

```ts
{ type: 'sync'; enabled: boolean }
```

Sent by either page when `#sync-editor` is toggled. `enabled: false` is the default the host assumes
before the first `sync` arrives, so a page that never posts it never receives a `focus`.

### 2.2 `focus` — host → page

```ts
{ type: 'focus'; nodeId: string | null }   // Dependency Graph
{ type: 'focus'; stepId: string | null }   // Logic Workflows
```

Posted when the host's selection listener resolves a declaration against the loaded model while
`sync` is enabled. `null` clears a sync-driven focus only; it never clears a focus the developer chose.

The page applies a `focus` only when all of these hold, and otherwise changes nothing:

1. the page's own `Sync with editor` toggle is on,
2. the id names a record present in the model or sequence the page currently holds,
3. the panel is not hidden and no analysis is in progress.

### 2.3 `excerpt` — page → host, then host → page

Request, sent when a node's or a step's details pane opens:

```ts
{ type: 'excerpt'; requestId: string; file: string; line: number }
```

`file` is workspace-relative with forward slashes; `line` is one-based. `requestId` is opaque to the
host and is echoed so a late reply cannot overwrite a newer pane.

Reply, exactly one per request:

```ts
// available
{
  type: 'excerpt';
  requestId: string;
  file: string;
  line: number;        // the cited line, echoed
  startLine: number;   // 1-based, inclusive
  endLine: number;     // 1-based, inclusive
  lines: string[];     // one entry per line, startLine..endLine
}

// unavailable (file deleted, unreadable, or outside the analysed folder)
{ type: 'excerpt'; requestId: string; unavailable: true }
```

Window rule *(contract-owned)*: the window includes the cited line, up to `4` lines above it and up to
`4` lines below it, clamped to the file's first and last line, and never more than `8` lines in total.
The cited line is always inside the window when the file has at least one line.

The page discards a reply whose `requestId` is not the pending one, and renders
`Source excerpt unavailable` for `unavailable: true` rather than failing. The host answers
`unavailable: true` for any file it cannot read; it never throws and never posts `error` for this.

### 2.4 `changes` — host → page

```ts
{ type: 'changes'; files: string[] }
```

Workspace-relative paths with forward slashes, matching the `file` field the model and the sequence
already carry. Sent to both panels when an analysis completes and whenever the host re-reads the Git
changed set.

- `files: []` means no badges: the page removes every `class="change-badge"`, shows nothing for an
  unavailable Git, a non-repository folder, or a clean tree, and hides `#changed-only`.
- When `files` is non-empty the page enables `#changed-only`; turning it on narrows the drawing to
  badged types, and a workflow sequence to badged steps.
- Untracked files are excluded; staged and unstaged modifications are included.

### 2.5 `createProfile` — page → host

```ts
{ type: 'createProfile' }
```

Sent when `#setup-banner-accept` is activated. The host writes `csharp-xaml-graph.profile.json` at the
root of the opened workspace folder using the suggestion it already derived, then re-analyzes and
posts `model` (graph) or `state` + `sequence` (workflows) as usual.

- Success: the banner is hidden and the graph is drawn with the new profile.
- Failure: the host posts `{ type: 'notice', text: 'Could not create the profile' }` and the banner
  stays; nothing else changes.

The banner is posted as part of the `model` payload the page already receives, not as its own message:
the host sets the suggestion it derived, and the page renders `#setup-banner` only when a suggestion is
present and the banner has not been dismissed this session.

## 3. Ordering and lifecycle rules

1. The host posts nothing but `settings`/`progress` before the page's `ready`.
2. A `focus` that arrives before `model` (graph) or `sequence` (workflows) is dropped; the page applies
   the next one it can honour.
3. `changes` may arrive before or after `model`; the page keeps the last set it saw and re-applies it to
   whatever drawing it holds.
4. `model` (graph) and `sequence` (workflows) reset path scope and arm folding respectively; layout,
   ranker and lane basis survive.
5. A re-entrant `excerpt` request supersedes the previous one; only the newest `requestId` renders.
6. No new message may be posted for cursor movement that resolves to nothing: the host filters before
   posting, so an unknown file, an excluded file, or an in-progress analysis costs no message.

## 4. Payload additions carried on existing messages

These are data, not new message types; the types themselves are pinned in `data-model.md`.

| Carried on | Field *(contract-owned)* | Contract |
| --- | --- | --- |
| `model` | `profileSuggestion` | present only when no `csharp-xaml-graph.profile.json` exists in the opened folder; absent means no banner |
| `model` | `changedFiles` | the same set as the `changes` message, so one payload can serve both |
| `sequence` | `layerByType` | declaring type → layer (`view`, `viewmodel`, `service`, `model`, `external`), computed host-side from the existing layer rules; a step with no derivable layer joins a catch-all lane |
| `sequence` | `changedFiles` | as above |

The headless workflow layer receives `layerByType` as plain data and keeps zero editor imports.

## 5. `Copy AI Fix Prompt` text

`Copy AI Fix Prompt` reuses the existing `copy` message: the page builds the Markdown and posts
`{ type: 'copy', text }`; the host writes it to the clipboard and the page reports
`AI fix prompt copied to the clipboard`. The template is fixed:

```markdown
# Fix prompt: {finding kind} in {file}:{line}

## What was found
{detail}

## Where
- File: `{file}`
- Line: `{line}`

## Involved edges or guards
{one bullet per involved edge, guard, or rule finding, or `None recorded.`}

## Rules in force
- Profile: `{profile file path, or built-in}`
- Rules: {comma-separated rule ids}

## What to do
{one sentence naming the change}
```

- `{file}` is the exact workspace-relative path, `{line}` the exact one-based line.
- The `## Rules in force` section is always present, so the text names at least one rule even when the
  finding has no edge or guard (SC-007).
- A cycle row cites the edges that close the cycle; a risk flag row cites the guard and the risk rule
  id; a convention violation row cites the convention rule id.
- The text is Markdown and is copied verbatim, with no leading or trailing blank line.
