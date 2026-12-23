# Contributing

The project uses [GNU AGPL version 3 only](LICENSE) (`AGPL-3.0-only`). Public submissions have not opened yet. When contributing original code, submit it under these terms and only if you have the right to do so. Keep contributors’ ownership and existing copyright notices intact.

Identify third-party code, data and graphics separately. Provide the upstream URL, version or revision, permission terms, changes and relevant dates. Preserve the applicable license and notices in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) and its linked files. Include the preferred form for editing and any necessary generation scripts. See [source distribution](docs/SOURCE-DISTRIBUTION.md).

1. Reproduce one problem using fictional data. Include platform, locale, zone and an exact UTC instant for sky issues.
2. Follow [the project guide](AGENTS.md). Add a regression that fails for the original reason. Explain any calculation tolerance and cite an independent reference when possible.
3. Keep changes scoped. Preserve existing migrations, offline operation and native navigation. State the risk tier, affected consumers, tests run and device gaps.
4. Obtain permission for assets and document origin, license, modifications and attribution. For a dependency change regenerate the lock and run `node scripts/license-inventory.mjs`. Review the resulting changes.
5. Follow [conduct](CODE_OF_CONDUCT.md) and [security](SECURITY.md). Use the PR template. Do not send real contacts, birth data, keystores or full device logs.

The core suite needs no private services. Start with an isolated checkout, install with `npm ci` and use the focused command from the README. For a bug fix, include the failing case and the corrected result. Use [the test guide](docs/architecture/TEST-IMPACT.md) for supported commands.

## Review

Open one pull request per change after submissions open. Explain compatibility, privacy effects, rollback and any new attribution. A maintainer should review data migrations, native changes and changes to CI before merging. Keep dependency updates separate. Use Turkish or English. Never put a security report in a public issue.
