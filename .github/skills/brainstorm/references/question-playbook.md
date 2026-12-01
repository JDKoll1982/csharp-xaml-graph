# The question playbook

Read this before the first question. It is the craft of the conversation, not a script.

## The only test before asking

Ask a question only when **both** are true:

1. the answer changes what gets built, how it is validated, or whether it is worth building; and
2. neither the request, the repository, nor an earlier answer already settles it.

If either is false, decide, state the decision in a line, and move on. A question that only
satisfies curiosity costs the user a turn and teaches you nothing that changes the work.

## Open question or named options?

| Situation | Ask like this |
| --- | --- |
| You do not yet know *why* they want it | One open question, in their words, no options attached. Their language carries intent that your options cannot. |
| You know the why, and 2–5 real choices exist | Sketch each choice concretely, with its trade-off, then say which you would pick and why. |
| One obvious answer exists | Do not ask. State the call and the reason, as a proposal they can correct. |
| The choice is about process (file location, how to show something, how deep to look) | Yours. Do it and say so. |

## How to write one

- Build it on the last answer or on something you found in the repository. Socratic, the way a sharp
  colleague would: "Voting closes before the meeting, and two members joined this month. Does someone
  who joins mid-round get a vote?"
- Plain language, pitched slightly above where the user is. Jargon only if you define it in the same
  sentence. Never use process jargon ("spec", "acceptance criteria", "user story") unless they did.
- Say what the answer would change when the reason is not already obvious. One clause is enough.
- One question per message. Two questions in one message gets one answered.

## Territory, not a script

Cover what the request leaves open, in whatever order their answers take you. Never read this list
out as questions.

- What kind of thing this is, and what makes it different from the obvious version.
- Why now, and what success looks like to *them*.
- Goals, non-goals, and anti-goals: what would make this a failure even if it technically works.
- Prior art: what they have used elsewhere, loved, or hated.
- The current state: what exists today, what has already been tried.
- Constraints they know about and you would not guess: deadlines, users, hardware, policies.
- The details they care about — and the ones they keep returning to.

## What not to ask

- Anything the code, the profile, or an existing spec already answers. Read first.
- Anything they already decided earlier in this conversation. Reopening a settled decision is worse
  than not asking.
- Trivia you can settle with a default and correct later at low cost.
- "Do you want me to proceed?" as a substitute for real uncertainty.

## Stopping rule

There is no cap. Stop when **no remaining answer would change what gets built** — that is a property
of the conversation, not a count. Before you stop, run the check:

- Can you state the intent, the users, and the definition of success without hedging?
- Can you describe how the chosen approach differs from the ones you rejected, and why?
- Would a competent builder need to come back to the user for anything except execution detail?

Three yeses and the questions are done. Any no is one more question, not a summary.

## Anti-patterns

| Anti-pattern | What it looks like | Do instead |
| --- | --- | --- |
| Interrogation | Five questions in one message, numbered | One question, then wait |
| Filler | "Any other requirements?" | Ask the one that would change the design |
| Premature options | Offering three architectures before you know the goal | Ask the open "why" question first |
| Assuming | "I'll take that as approval" | Only an explicit yes is approval |
| Silent decision | Choosing a framework and not mentioning it | "I'm going with X because Y" in one line |
| Spec drift | Quietly writing the spec as you go | Design note now, `/speckit-specify` next |

## Two worked exchanges

**Open, because the why is missing**

> "Make me a website for my bakery."
> "If it is mostly for people deciding whether to stop by, I would lead with hours and what is in
> the case today; taking orders is a different site. What should someone do when they land on it?"

**Named options, because the why is known**

> "You said it is for regulars checking today's bread. Two shapes fit: a single page with today's
> list at the top and everything else below, or a list-first page with one tap to call. The second
> is better on a phone in the street; the first is better for a link in a bio. I would take the
> second. Which?"
