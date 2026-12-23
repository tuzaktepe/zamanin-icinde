# Changelog

## Unreleased · Source licensing · 2026-12-22

- Apply GNU AGPL version 3 only to original project code. Preserve upstream terms and document the Android template adaptations and build inputs.
- Include the icon source and generation script for the existing artwork. No application logic, dependency versions or platform settings changed in this step.

## Unreleased · Phase 2

- Separate preference changes from record writes and surface failed saves. Check collection digests across tabs and protect unreadable or mismatched data.
- Let users inspect recoverable entries, verify a local copy and confirm recovery. Preserve the copy until a separate deletion decision after successful verification.
- Invalidate personal sky caches when inputs change. Check cached natal geometry and prevent obsolete results from replacing newer records.
- Order widget updates and reconcile managed reminders after interruptions or permission changes. Physical Android acceptance is outstanding.
- Prepare bilingual setup instructions and public test examples. The synthetic J2000 fixture checks regression against the same engine. Independent reference checks remain on the roadmap.

## Earlier groundwork · 2026-12-14

- Validate Placidus results in one place and recalculate cached charts made by the earlier engine version.
- Use signed geocentric speed across live and simulated views. Maintain station labels independently.
- Derive the widget ascendant from Swiss for the selected observer. Refresh calendar labels on Android callbacks and retire old sky readings. Present three vertically spaced rows on both sizes.
- Limit compiler roots and test discovery to current work. Add WASM, widget and simulation regression coverage, a dependency inventory and verification workflow.
- Replace personal examples with synthetic values in selected development fixtures and the new-install sample. Existing user records remain unchanged.

No release tag has been issued. Android versionName remains 1.2 and versionCode remains 3.
