---
name: "brainstorm"
description: "Turn a vague or new request into an agreed design before any code is written: recon the repository, ask one plain question at a time, play the understanding back, lay out two or three concrete approaches, and write a dated design note. Use when a request is new, vague, feature-sized or open-ended, when the user asks to brainstorm, explore options, or design something first, or when a spec-kit spec does not exist yet."
argument-hint: "[what you want to build or change]"
metadata:
  author: "JDKoll1982"
  version: "1.0.0"
---

# Brainstorm

## User Input

```text
$ARGUMENTS
```

Consider it before proceeding. If it is empty, ask what the change is.

## The one rule

Do not write implementation code, scaffold a project, or start task work in this conversation until a design note is approved (or the user opts out). Two things are not implementation:

- a spike the user agreed to;
- doing what they asked after they opted out of the questions.

**Opt-out.** If the user says "just dive in", "skip the questions", "no brainstorm" or similar, state in one line the significant how-it-gets-made choice you are making (platform, approach, tooling), journal nothing, and continue with the normal workflow. Do not ask twice.

## Pre-flight

1. **Hook pass.** If `.specify/extensions.yml` exists, read `hooks.before_brainstorm`. Dispatch it by the same rules the spec-kit skills use (see [speckit-specify](../speckit-specify/SKILL.md)): skip `enabled: false`, skip any entry whose `condition` is non-empty, emit the optional block or the mandatory block with `EXECUTE_COMMAND:`, and wait for mandatory hooks. If the YAML cannot be read, say so once, name that no hooks were checked, and continue.
2. **Record the start.** Journal the step so Companion knows it ran:

   ```bash
   python .specify/extensions/companion/scripts/write-context.py --hook start --step brainstorm
   ```

   Use `python3` where `python` is absent. Skip this silently when `.specify/companion/nodes/brainstorm/_order.yml` does not exist (a checkout without the step declaration). If the script fails, say once that the step was not recorded and carry on; bookkeeping never stops the work.
3. **Look before you ask.** Read what the user pointed at, the modules the change touches, and any spec already under `specs/`. Keep reading until you can explain how the relevant parts work today and what this change would touch.

## Step 1 — One question at a time

Read [question-playbook.md](references/question-playbook.md) before the first question. Then:

- Ask only when the answer would change what gets built, and neither the request nor the repository answers it already.
- One question per message. There is no cap; stop when nothing left would change the build.
- Do not yet know *why* they want it: ask an open question with no options attached.
- Know the why and the choices can be named: sketch each concretely, with what it trades off, and say which you would pick.
- Process decisions (where a file goes, how to show something, how far to look) are yours: decide, state it, move on.

## Step 2 — Play it back

As soon as you understand one part well enough to describe it, describe it back in 200–300 words and end by asking what is wrong or missing. Attribute honestly: what they said is theirs; anything you filled in is your proposal, with your reason. Playback and questions alternate for the whole conversation.

## Step 3 — Lay out the approaches

Before writing anything up, put the ways of building it in a message of their own: two or three real alternatives, the weak ones dropped, each sketched concretely enough to picture with what it trades off, one recommended with a reason, then ask which way they want to go. If there is genuinely one sensible way, say so and explain why the others do not fit.

## Step 4 — Size it, then write the note

Say how big the work is in plain words: a **small change** (short note) or a **project** (full note). Use [design-doc-template.md](references/design-doc-template.md).

- Path: `specs/brainstorms/YYYY-MM-DD-<topic>-design.md`, kebab-case topic, today's date.
- One file per brainstorm. Never overwrite an existing note: add `-2`, `-3`.
- Tell the user where it was written.

If the work turns out to be several independent projects, say so, agree an order, and brainstorm them one at a time.

## Step 5 — Approve, then record the finish

Ask for approval of the note. Only an explicit yes ("approved", "looks good", "go ahead") counts; silence, or "ok" about something else, does not.

- Approved: journal the finish with `--hook finish --step brainstorm` (same rules as pre-flight), then dispatch `hooks.after_brainstorm`.
- Changes asked for: revise the note and ask again. Record nothing.
- Opted out here: record nothing.

## Step 6 — Hand off

Offer the next step; do not take it silently. The natural hand-off is:

```text
/speckit-specify design note: specs/brainstorms/<file> — <one-line request>
```

The note stays where it was written. Nothing is copied into the feature folder, so there is one source of truth and no silent drift. If the user declines the hand-off, stop.

## Failure rules

- Never claim a step was recorded when the command failed.
- Missing Python, `.specify`, or the writer is never a reason to stop brainstorming.
- A broken `extensions.yml` is reported once and then ignored; it never blocks the conversation.

## Done when

- [ ] Repository recon done; no question asked that the code already answers
- [ ] Questions asked until no remaining answer would change the build
- [ ] Approaches laid out and one chosen by the user
- [ ] Design note written at `specs/brainstorms/` and approved
- [ ] Start and finish journaled, or the failure stated once
- [ ] Hand-off to `/speckit-specify` offered
- [ ] No implementation code written before approval
