# Spec Delta: Task dependencies and critical path

Status: approved by the user's “OK làm tiếp đi” for the next dependency-safe task

## Objective

Let a planner add task prerequisites and see the longest dependency chain and task slack, while keeping the static, offline-first app.

## Current behavior

- Tasks have generated IDs and effort days, but no prerequisite links.
- The estimate summary totals effort and team capacity, without scheduling task order.
- Handoff exports list the integration task as depending on every task, while other task dependencies are blank.

## New behavior

- Store task prerequisites in `dependsOn`, using task IDs; provide an accessible editor in task details.
- Preserve IDs for unchanged generated tasks across recomputes. Do not recycle removed IDs into a different task while saved dependency links may refer to them.
- The generated integration task depends on all non-pending tasks by default; users can edit its prerequisites.
- Calculate earliest/latest start and finish, slack, the critical chain, and its effort duration from task `days` and `dependsOn`.
- Reject self-links, missing IDs, links to pending tasks, and cycles; explain the invalid dependency in the UI.
- Include dependencies and critical-path details in Markdown and Handoff exports.
- Upgrade project state and PWA branding to V8; import V6/V7/V8, keep a V7 recovery copy when migrating, and retain the existing Figma-token key.

## Success criteria

1. V7 state migrates to V8 without dropping task edits, sources, matrix, estimates, or Figma-token storage.
2. Dependency edits survive recompute and are represented by the same task IDs.
3. Self, missing, pending-task, and cyclic links produce a clear validation error and do not replace the last valid dependency graph.
4. A branching fixture produces the expected critical path, duration, and slack; zero-duration pending tasks do not affect the result.
5. Integration defaults to depending on every non-pending task.
6. Markdown and Handoff outputs include task dependency IDs; handoff no longer invents dependencies for a manually customized integration task.
7. Root JavaScript syntax checks and all `checks/*.cjs` pass.

## Boundaries

- Use estimated `task.days` as durations; this is effort-based CPM and does not level work by owner availability.
- No calendar dates, Gantt chart, snapshots/source diff, OCR/parser change, stable requirement-ID redesign, or ReqCov/CI integration in this task.
- No new runtime dependency, backend, bundler, npm install, or AI API call.

## Plan

| ID | Task | Owner | Dependency | Complexity | Risk | Acceptance |
|---|---|---|---|---|---|---|
| V8-1 | Add persisted task dependencies, CPM summary, V8 state migration, and exports | Codex | — | HIGH | HIGH | Criteria 1–7 |
| V8-2 | Store requirement/Figma snapshots, compare source changes, and create review tasks | Codex | V8-1 | MEDIUM | MEDIUM | Changed sections and affected task IDs are reviewable without overwriting the current project. |
| V8-3 | Preserve stable requirement IDs and export optional requirement-to-test coverage | Codex | V8-2 | MEDIUM | MEDIUM | IDs survive edits/import/export; coverage export detects orphan links without adding runtime dependencies. |

## Execution result

| ID | Status | Evidence |
|---|---|---|
| V8-1 | ✅ DONE | All root `node --check`, `checks/*.cjs`, manifest JSON, and `git diff --check` passed. CPM branch/slack, stable IDs, invalid-link guards, V8 migration/quota fallback, and dependency export checks pass. Chromium replay updated T2→T1, recalculated the critical chain, and rejected a cycle. |
| V8-2 | ⬜ TODO | Next dependency-safe task. |
| V8-3 | ⬜ TODO | Depends on V8-2. |

### Validation limits

- The task schedule uses effort days and does not level work by owner capacity.
- The browser runner blocks service workers, so offline cold reload remains unverified.
- A 375×812 dark-mode browser capture showed the task and dependency controls; visual contrast/overflow still needs a manual screenshot review.
