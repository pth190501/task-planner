# Spec Delta: Task Planner V7 Guided Start

Status: approved by the user's "Làm đi" instruction

## Objective

Upgrade the shipped V6 static PWA to V7 with a safe in-place V6 state migration and a one-click sample start. A new user should be able to see the three-step flow without searching for sample files. Existing project data and the separately stored Figma token must remain available.

## Current behavior

- Product shell and localStorage project state are version 6.
- The sample files exist in `samples/`, but users must select or paste them manually.
- The UI has a three-step flow, local Figma comparison, estimates, and exports.
- The service worker caches the app shell; sample files are not in its install list.

## New behavior

- Brand the app and PWA cache as V7; state import accepts V6 and V7, normalizes to state version 7, and preserves existing fields.
- Write V7 projects to `taskPlannerV7`. When migrating, copy and read back V6 data before using the V7 key, and retain `taskPlannerV6` as a recovery copy. If duplicating the state fails for quota, keep using the V6 key in place rather than discard the project.
- Keep the Figma token at `taskPlannerV6.figmaToken`; do not copy or rewrite credentials during the version change.
- Add a “Dùng bộ mẫu” action that loads the bundled URD Markdown and Figma text list, with confirmation before replacing existing document/Figma inputs. Preserve project name, deadline, team, and estimate factors.
- When a user moves between steps, focus the new step heading so keyboard and screen-reader users hear the new context.
- Cache the sample assets with the V7 app shell so the sample start works offline after installation.
- Keep the three-step UI, no backend, no bundler, and no new runtime dependency.

## Success criteria

1. A V6 project normalizes to version 7 without dropping sources, matrix, tasks, or factors; V7 is read back before selecting the new key, and V6 is retained when the copy succeeds.
2. If quota prevents copying, the legacy state remains usable in place and the user is told about the storage limit.
3. A V6 JSON export can be imported by V7 and is re-exported with version 7.
4. The sample action loads `samples/URD-mau.md` and `samples/figma-danh-sach.txt`, then the pipeline reports 7 frames, 5 bases, and 4 states.
5. If a project already has document or Figma input, cancelling the confirmation leaves it unchanged.
6. User-initiated step changes focus the corresponding step heading.
7. The service worker shell includes the V7 state module and sample files; all existing module checks continue to pass.
8. Token storage remains outside state, AI prompts, JSON, Markdown, and ZIP outputs.

## Boundaries

- Always preserve V6 data while migrating; normalize only known top-level state fields.
- Do not move, rewrite, or duplicate the Figma token key.
- No new CDN/library, npm install, backend, or AI API call.
- V5 migration, OCR, CSV auto-loading in the demo button, and broader navigation redesign remain out of scope.

## Plan

| ID | Task | Owner | Dependency | Complexity | Risk | Suggested Model/Effort | Acceptance |
|---|---|---|---|---|---|---|---|
| V7-1 | Add pure state V6→V7 normalization and tests | Codex | — | MEDIUM | HIGH | Sonnet / MEDIUM | V6 and V7 fixtures preserve fields and produce version 7; invalid input uses empty defaults. |
| V7-2 | Add sample-start action with non-destructive confirmation | Codex | V7-1 | LOW | MEDIUM | Haiku / LOW | Empty project loads the bundled URD/Figma data; populated project is unchanged when cancelled. |
| V7-3 | Update app branding, manifest, service-worker cache and README | Codex | V7-1, V7-2 | LOW | MEDIUM | Haiku / LOW | V7 shell caches module and sample assets; README documents V6 migration and sample start. |
| V7-4 | Verify migration, sample UI, cache shell, and regression checks | Codex | V7-1–V7-3 | MEDIUM | MEDIUM | Sonnet / MEDIUM | `node --check` and all checks pass; browser replay confirms sample entry and cancellation; remaining manual PDF/DOCX/offline/device checks are recorded. |

## Execution result — 2026-12-01

| ID | Status | Evidence |
|---|---|---|
| V7-1 | ✅ DONE | State check covers V6/V7 normalization, retained V6 backup, V7 readback, simulated quota fallback, token exclusion and V7-safe export. |
| V7-2 | ✅ DONE | Isolated Chromium replay loaded both sample assets, showed the 7-row comparison, and confirmed cancelling replacement kept pasted input without fetching samples. |
| V7-3 | ✅ DONE | Manifest JSON, app shell entries, sample paths, script order and README were checked. |
| V7-4 | ✅ DONE | All root JavaScript syntax checks and `checks/*.cjs` passed; sample parser reports 7 frames, 5 bases and 4 states; `git diff --check` passed. |

### Remaining manual QA

- ⚠️ A real browser's localStorage quota limit was simulated with a storage stub; browser-specific quota behavior was not forced.
- ⚠️ The controlled browser runner blocks service workers, so an offline cold reload after install was not verified.
- ⚠️ Real PDF/DOCX file-picker ingestion and mobile/dark visual review remain manual checks from the V6 checklist.
