# The design note

## Where it goes, and what it is called

`specs/brainstorms/YYYY-MM-DD-<topic>-design.md`

- Date is the day the note is written.
- `<topic>` is kebab-case and specific: `profile-merge-rules`, not `improvements`.
- One file per brainstorm. If the name exists, add `-2`, `-3`; never overwrite.
- The note stays here when the work is specified. `/speckit-specify` is pointed at it; it is not
  copied or moved, so there is exactly one version to keep current.

## Two sizes

| Size | When | Shape |
| --- | --- | --- |
| Short | A small change: one file, one behaviour, a day of work | Every section below in one or two lines |
| Full | A project: several moving parts, or more than one person depends on it | Full sections, still one or two pages |

Say the size out loud before writing. If the work grows mid-note, stop, say so, and step up a size.

## The full note

```markdown
# <Topic> — design

## Intent
What this is for, who it serves, and why now. Their words where you have them.

## Success looks like
How we will know it worked, in observable terms.

## Goals, non-goals, anti-goals
- Goals: ...
- Non-goals: ...
- Anti-goals: what would make this a failure even if it technically works.

## Constraints
What the codebase, the users, the platform, or a policy already rules out.

## Approaches considered
| Approach | How it would work | Trades off | Verdict |
| --- | --- | --- | --- |
| A | ... | ... | chosen / rejected, why |

## Decisions
Each decision, marked **theirs** (they chose it) or **mine** (you proposed it, with the reason).
Never relabel your proposal as their decision.

## Open questions
Anything still unresolved, with what would settle it. Empty is a valid answer.

## Left to the builder
What the implementation may decide freely, and what it must not change.

## Hand-off
The one-line request for `/speckit-specify`, pointing at this file.
```

## Writing rules

- Attribute honestly. "They chose the list-first page" and "I chose Postgres because the repo already
  runs it" are different sentences and both belong.
- Concrete over complete. A number, a name, a path, or a sketch of what the user sees beats a
  paragraph of adjectives.
- No invented requirements. If it was not said and you did not propose it, it is not in the note.
- Keep it readable by a builder who was not in the conversation: they should be able to plan from
  it without coming back.
- The short form keeps the same headings. An empty section is a signal, not a gap to fill with
  filler.
