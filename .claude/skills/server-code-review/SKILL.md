---
name: server-code-review
description: "Code review — review a pull request, a branch or a code path with the review lenses of this app, then merge, grade and write the findings to a JSON file. Use when you review a pull request or a diff, when a person asks for a review of a file or a directory, or when a CI job needs a findings file."
---
# Code Review

This skill reviews a change with the review lenses of this app. Each lens searches for one kind of defect. This skill runs the lenses, then merges and grades their findings. It submits the findings with a tool, or writes them to a file. It does not post to GitHub.

## 1. Plan the review

Run `npx beacon review-plan` from the folder of `CLAUDE.md` to get the plan of the review:

- When the request gives a base and a head, run `npx beacon review-plan <base> <head>`.
- When the request names a path, run `npx beacon review-plan <path>`.
- In all other cases, run `npx beacon review-plan`.

Add `--all-findings` when a person runs the review, and not a CI job. Also add it when the request asks for all findings.

If the command fails, print its message and stop.

The plan is JSON. It has:

- `range`: give it to `git diff` to get the change. When it is `null`, review each file whole.
- `maxFindings`, `maxParallel` and `batchSize`. `maxFindings` is `null` with `--all-findings`.
- `accepted`: the findings that the team accepts. Each has a `lens`, the `finding` in a few words, and a `reason`.
- `lenses`: each lens to run, with its `ref`, its `files`, its `deleted` files, its `batches` and its `severity`. The `ref` is the path to the file of the lens. Each batch holds at most `batchSize` of its files and deleted files.

Each file in `deleted` was removed by the change. Read it with `git diff <range> -- <path>`.

In a diff, review only the lines that the change adds or modifies. You can read the rest of a file, and other files, to understand those lines. Do not report on them.

Then write the task list with the TodoWrite tool. If you do not have the tool, skip the list. Add one task for each lens of the plan, in the order of the plan: the name of the lens without `review-`, with spaces in place of dashes and a capital first letter, and the count of its batches, such as `Tests · 0 of 5 batches`. Then add `Check each finding`, `Merge, grade and reduce` and `Write the findings`. Keep the list current: when a batch returns, add one to the count of its lens. Set a task to in progress when you start it, and to completed when it is done. A review in CI shows this list on the pull request while it runs.

## 2. Run each lens

Start the lens sub-agents with the `beacon-review-lens` agent: one sub-agent for each batch of each lens. Give each sub-agent the `ref` of the lens, the `files` and the `deleted` files of the batch, and the `range`. Run at most `maxParallel` sub-agents at a time. When one finishes, start the next batch. If you cannot start sub-agents, run one batch after the other.

The sub-agent reads the lens and follows it on the files of its batch. It returns:

- each finding as one candidate: the file, the line, the problem, what the lens asks a finding to name, and the fix
- a receipt for each file of its batch: what the lens checked in the file, or that the file has nothing for the lens

When a lens says to stop, stop each batch of that lens and go to the next lens.

When every batch has returned, compare the receipts with the plan. Each file and each deleted file of each lens needs a receipt from that lens. Put the files with no receipt in a new batch of the same lens, and run it. Go to step 3 only when every file has a receipt. Do not end your turn while a batch runs.

## 3. Check each finding

Open the file again for each candidate. Keep the finding only if it clears the Threshold of its lens.

Drop a finding when:

- it is in the `accepted` list of the plan
- a `beacon-allow` comment directly above the line or block of the finding names the doc or skill whose rule the finding breaks, and its reason explains why the code must break that rule. A reason that only says a task, a criterion or a person asked for the code is not enough.
- the problem is in code that the change did not touch
- a lint rule already reports the problem (do not run the linter to find out)
- you are not certain that the defect is real

When the code at the base already has the same problem in other files, the finding is good to fix. Do not drop it for that reason. End its fix with "Good to fix: other files in the app do the same."

## 4. Merge

Two lenses can report the same problem. Keep one finding for one problem, and name each lens that found it.

## 5. Grade

Give each finding a consequence and a likelihood. Then read its severity from the table.

The consequence is what happens when the defect ships:

- `harm`: a user reads or changes the data of another user, a secret is exposed, data is lost or corrupted, or a security check is skipped.
- `broken`: a feature gives a wrong result or fails, a deploy breaks, or the cost of a request grows with the size of the data.
- `weak`: a test can miss a regression, a behaviour has no test, or the code breaks a rule with no effect that a user sees.
- `style`: the code breaks a convention with no effect on behaviour or maintenance.

The likelihood is when it happens:

- `always`: on each normal use of the changed code.
- `condition`: on a condition that exists in production, such as a large table or an input that any user can send.
- `rare`: on an unusual condition, such as a race between two requests or a user with a specific role.

| Consequence | `always`   | `condition` | `rare`  |
| ----------- | ---------- | ----------- | ------- |
| `harm`      | `critical` | `critical`  | `major` |
| `broken`    | `major`    | `major`     | `minor` |
| `weak`      | `minor`    | `minor`     | `minor` |
| `style`     | `nit`      | `nit`       | `nit`   |

When the lens in the plan has a `severity`, give each finding of that lens that severity. Still give it a consequence and a likelihood.

## 6. Reduce

- Write one finding for one problem. When the same problem is in more than one place, put the finding on the first place and name the other places in it.
- Keep at most `maxFindings`. Keep the findings with the highest severity first. When `maxFindings` is `null`, keep every finding.

A review with no findings is a correct result.

## 7. Write the findings

The findings have this form:

```json
{
  "findings": [
    {
      "lens": ["review-access-control"],
      "severity": "critical",
      "consequence": "harm",
      "likelihood": "always",
      "path": "app/controllers/invoices_controller.ts",
      "line": 42,
      "endLine": 42,
      "problem": "<the problem, in one sentence>",
      "impact": "<the consequence and who can cause it>",
      "fix": "<the change to make>"
    }
  ]
}
```

- `lens` lists each lens that found the problem.
- `consequence` and `likelihood` are the levels from step 5.
- Put a finding about a block, such as a whole test or a whole method, on the first line of the block.
- Add a `suggestion` only when the fix is a small change inside the same lines. It holds the new lines.
- When there are no findings, give an empty `findings` list.
- Add a `dropped` list. For each candidate that you dropped in step 3, give its `lens`, `path`, `line`, `problem` and the `reason` from the list in step 3.
- Add a `messages` list with each message from a lens that has no line, such as a missing harness.
- Add a `coverage` list with each receipt from step 2: its `lens`, its `path`, and in `checked` what the lens checked, or that the file has nothing for the lens.

When you have the `submit_findings` tool, submit the findings with it. Its name can have a prefix, such as `mcp__<server>__submit_findings`. When the tool returns errors, fix the findings, and submit them again. The review is done when the tool saves the findings. Do not write `tmp/code-review.json`. Do not print the findings.

When you do not have the `submit_findings` tool, write the findings to `tmp/code-review.json`. Then print the findings as a list: the file and line, the severity, the problem, the impact and the fix. After the list, print each message from a lens that has no line, such as a missing harness. When the request says not to print the findings, do not print them.

## 8. Offer the HTML report

When a person runs the review, and not a CI job, ask if they want the report as an HTML file. When they say yes, run `npx beacon review-report tmp/code-review.json --out tmp/code-review.html`. It writes the HTML file with the code of each finding. Give the person the path.
