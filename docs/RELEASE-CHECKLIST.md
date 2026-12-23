# Release checklist

Private review draft. Check each gate against the exact files to be shared.

## Before source publication

- [ ] Verify repository ownership, visibility, existing branches and any unrelated history. Agree on author identity.
- [ ] Review the file manifest, staged diff, commit metadata, all reachable refs and screenshots. Use only fictional data. Keep earlier private history separate.
- [x] Record maintainer approval of [AGPL-3.0-only](../LICENSE) for original project code on 2026-12-22.
- [ ] Recheck the final source manifest against [distribution details](SOURCE-DISTRIBUTION.md), [component notices](../THIRD_PARTY_NOTICES.md) and asset permissions. Include the icon editing source, generator, wrapper and applicable license texts. Exclude application binaries, installed packages and private records.
- [ ] Verify the [security channel](../SECURITY.md), conduct escalation, [privacy statement](../PRIVACY.md) and third-party service terms. Clear dependency findings.
- [ ] From a fresh checkout run the [documented checks](architecture/TEST-IMPACT.md) with a clean dependency install. Exercise ordinary, documentation-only and inventory-only pull requests. Require the observed CI check and review changes to workflows.
- [ ] Record explicit permission for publication. A passing workflow grants no permission.

## Before hosting or distributing binaries

- [ ] Generate target-specific inventories for web, WASM and Android. Match all source, build scripts and notices to the exact artifacts. Test the corresponding source offer.
- [ ] Validate the user-facing attribution, permissions, backup, retention and restore policy against actual behavior.
- [ ] Complete physical acceptance with synthetic records. Include upgrade, two widget sizes, notification permission, interrupted recovery and restart.
- [ ] Review release version, signing continuity, artifact hashes, rollback and release notes separately. Never share private signing material or distribute debug outputs.
