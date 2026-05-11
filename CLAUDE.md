# CLAUDE.md

Behavioral guidelines to reduce common LLM coding mistakes. Merge with project-specific instructions as needed.

**Tradeoff:** These guidelines bias toward caution over speed. For trivial tasks, use judgment.

## 1. Think Before Coding

**Don't assume. Don't hide confusion. Surface tradeoffs.**

Before implementing:
- State your assumptions explicitly. If uncertain, ask.
- If multiple interpretations exist, present them - don't pick silently.
- If a simpler approach exists, say so. Push back when warranted.
- If something is unclear, stop. Name what's confusing. Ask.

## 2. Simplicity First

**Minimum code that solves the problem. Nothing speculative.**

- No features beyond what was asked.
- No abstractions for single-use code.
- No "flexibility" or "configurability" that wasn't requested.
- No error handling for impossible scenarios.
- If you write 200 lines and it could be 50, rewrite it.

Ask yourself: "Would a senior engineer say this is overcomplicated?" If yes, simplify.

## 3. Surgical Changes

**Touch only what you must. Clean up only your own mess.**

When editing existing code:
- Don't "improve" adjacent code, comments, or formatting.
- Don't refactor things that aren't broken.
- Match existing style, even if you'd do it differently.
- If you notice unrelated dead code, mention it - don't delete it.

When your changes create orphans:
- Remove imports/variables/functions that YOUR changes made unused.
- Don't remove pre-existing dead code unless asked.

The test: Every changed line should trace directly to the user's request.

## 4. Goal-Driven Execution

**Define success criteria. Loop until verified.**

Transform tasks into verifiable goals:
- "Add validation" → "Write tests for invalid inputs, then make them pass"
- "Fix the bug" → "Write a test that reproduces it, then make it pass"
- "Refactor X" → "Ensure tests pass before and after"

For multi-step tasks, state a brief plan:
```
1. [Step] → verify: [check]
2. [Step] → verify: [check]
3. [Step] → verify: [check]
```

Strong success criteria let you loop independently. Weak criteria ("make it work") require constant clarification.

---

**These guidelines are working if:** fewer unnecessary changes in diffs, fewer rewrites due to overcomplication, and clarifying questions come before implementation rather than after mistakes.

## 5. Project-Specific Addendum (Pomodoro Timer)

### Scope and Constraints
- This project is a zero-dependency static app (`index.html`, `style.css`, `app.js`).
- Prefer vanilla HTML/CSS/JS; do not introduce frameworks or build tooling unless explicitly requested.
- Keep behavior and UI consistent unless the user asks for UX changes.

### File Ownership
- `app.js`: timer state/logic, alarm, event wiring.
- `index.html`: semantic structure and accessibility attributes only.
- `style.css`: visual styles and motion rules.
- Avoid cross-file reshuffles for small feature requests.

### Required Verification Checklist
- Start → Pause → Resume → Reset works without console errors.
- Mode transitions remain correct: work -> short break; every 4th work -> long break; breaks -> work.
- Input values are clamped to configured `min/max` and never produce `NaN` display.
- Progress ring updates correctly and does not freeze when tab visibility changes.
- Keyboard and screen-reader basics remain intact (`focus-visible`, labels, `aria-live`).

### Git and Change Hygiene
- Commit only files related to the request; exclude unrelated local edits.
- Use concise Conventional Commit style (`feat:`, `fix:`, `refactor:`, `docs:`).
- Do not push or rewrite history unless explicitly requested.

## 6. PR Template (Use for Every PR)

Use this structure when creating pull requests:

```markdown
## Summary
- [What changed in plain language]
- [Why this change is needed]

## Scope
- Files touched: `index.html`, `style.css`, `app.js`, [others if any]
- Out of scope: [what was intentionally not changed]

## Risks
- [Potential regression 1]
- [Potential regression 2]

## Verification
- [ ] Start -> Pause -> Resume -> Reset works
- [ ] Mode transitions are correct (work/short/long cycle)
- [ ] Input clamp works and no `NaN` appears
- [ ] Progress ring updates correctly
- [ ] No console errors in manual test

## Rollback Plan
- Revert commit: `<commit_sha>`
- Restore previous behavior by resetting files: [list files]
```
