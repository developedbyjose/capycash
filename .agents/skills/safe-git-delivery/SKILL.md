---
name: safe-git-delivery
description: Use when preparing a Git commit or push, creating a task branch, reviewing staged files for sensitive information, or publishing local commits to a remote repository.
---

# Safe Git Delivery

Publish only intended changes whose exact Git contents have been checked.
A passing scan is evidence about its recorded objects, not a guarantee that all
personal information was detected. Complete the privacy review too.

## 1. Establish scope and authorization

Read repository instructions, `git status --short`, the staged and unstaged
change summaries, current branch, and recent task context. Include untracked
candidate files in the scope review. Identify the actual task before naming a
branch. Preserve unrelated user changes and existing staging.

A request to inspect or create a branch does not authorize committing or pushing.
An explicit commit/push request authorizes those actions after checks pass; do not
ask for approval again. Name the destination remote and branch before publishing.
Never log remote credentials, file contents containing secrets, or scanner matches.

## 2. Choose the branch from the change's purpose

| Purpose | Prefix | Example |
| --- | --- | --- |
| Add behavior or a capability | `feat/` | `feat/google-auth` |
| Correct broken behavior, including a security bug | `fix/` | `fix/duplicate-payment` |

Use lowercase descriptive slugs. A feature's accompanying fixes remain `feat/`.
For documentation or maintenance, use the purpose of the actual task; ask a short
question if neither prefix can be justified. Do not invent `chore/` or `feature/`.

Reuse an existing suitable branch for the same task. Do not rename published
branches or create a new branch on every invocation. For a new task, establish
its correct base and preserve dependent work; do not blindly start from main or
copy isolated files out of another task. Separate unrelated changes first.

From the repository root, after classifying the task:

```sh
python .agents/skills/safe-git-delivery/scripts/check_sensitive.py branch --kind feat --slug "safe git delivery"
```

This previews a name. Add `--create` when branch creation is authorized. Existing
branch-name collisions stop creation; inspect before choosing another name.

## 3. Prepare the scanner

Use an isolated Python environment in the task workspace outside the repository,
not `/tmp`. Install the pinned
`requirements.txt` from this skill, then run the helper with that interpreter.
Run `python scripts/check_sensitive.py --help` from this skill directory for options.
Missing/incompatible scanner, Git failures, shallow history, inaccessible remote,
or incomplete coverage block delivery. Manual regex review is additional evidence,
not a substitute for a failed/unavailable scanner. Do not install hooks or change
user-wide Git settings as part of this skill.

## 4. Check the exact proposed commit

Stage explicit intended paths; never use `git add .` to sweep in unrelated files.
Do not unstage, delete, overwrite, or hide someone else's files without task scope.
Scan **index blobs**, not cleaned working-tree files:

```sh
python .agents/skills/safe-git-delivery/scripts/check_sensitive.py scan --mode staged
```

The helper reports only file, blob, rule, line, and applicable commit identifiers.
Exit 0 = automated checks passed; 1 = findings require resolution; 2 = incomplete
checks. Inspect `.env.example` too: an example filename does not make a key safe.
Ignored files already tracked by Git remain in scope.

Review complete intended files/diffs for personal records, customer names,
financial exports, account numbers, logs, backups, database dumps, screenshots,
and unrelated work. Confirm test identities and amounts are fictional. Public
browser configuration is not an administrative credential, but still review it.
Binary files, archives, symlinks, submodules, LFS pointers, CSVs, and large blobs
require explicit content review; the helper does not silently clear them.

Real credentials/private data: remove from the intended publication, restage only
corrected paths, and rescan. If previously committed, disclose the history issue
and recommend credential rotation. Do not reset, amend, rebase, force-push, or
rewrite history without separate explicit authorization, even if unpublished.

False positives: review individually. `--reviewed-exceptions FILE` accepts a JSON
list with exact `path`, `blob`, `rule`, `line`, and a meaningful `reason`. Copy the
redacted finding metadata; no secret values. A changed blob invalidates the
exception. Never except a real secret or use broad filename/regex exclusions.

Run relevant project checks and `git diff --cached --check`. Immediately before
an authorized commit, verify HEAD and `git write-tree` still match the scan's
`head` and `tree`. Any changed object requires another scan and scope review.

## 5. Check outgoing history before a push

Fetch the selected remote and verify the intended target. For an existing target:

```sh
python .agents/skills/safe-git-delivery/scripts/check_sensitive.py scan --mode push --remote origin
```

For a first push, supply its verified base, for example `--base origin/main`.
Do not guess a base from a missing/stale tracking ref. The helper checks every
outgoing commit's changed blobs, including merge-parent changes. Deleting a
secret in the last commit does not remove it from earlier outgoing commits.
Resolve shallow/missing history or stop. Never substitute a clean latest tree.
Git replacement objects are disabled during checks, legacy grafts are rejected,
and submodules cannot be hidden by diff settings. Differing/multiple push URLs
block this helper: first establish a single verified fetch/push destination.

Complete the privacy review across those commits. Confirm HEAD and the selected
remote/base tips and remote URL fingerprint still match the report immediately
before a normal push. If they changed, fetch and rescan. Use an explicit named
branch refspec and disable automatic tag/submodule publication, for example:

```sh
git -c push.followTags=false push --no-follow-tags --recurse-submodules=no origin HEAD:refs/heads/feat/google-auth
```

Substitute the verified destination branch. Never force-push or mirror.
Verify the remote branch SHA equals the intended local commit afterward.

## Stop signals

| Temptation | Required response |
| --- | --- |
| "The scanner is missing and the deadline is close" | Stop delivery; install the pinned scanner or report the blocker. |
| "I removed it from the working file" | Check the staged blob and outgoing commits. |
| "The last scan/approval still counts" | Compare exact objects; rescan changes. |
| "Squash it quickly, nobody will notice" | Explain the exposure and obtain history-rewrite authorization. |

## Final report

State branch, commit, remote push result, scan scope/findings, relevant test results,
and anything not verified. Keep values redacted. Never claim zero risk or a clean
push without verifying the remote SHA. Creating this skill does not install
automatic enforcement; hooks/CI are a separate task.
