# Security

This repository provides source code. No supported binary release or security response time has been announced.

## Report privately

Use GitHub's [private vulnerability reporting](https://docs.github.com/en/code-security/security-advisories/guidance-on-reporting-and-writing-information-about-vulnerabilities/privately-reporting-a-security-vulnerability) when available. Open the repository's **Security** tab and choose **Report a vulnerability**. If the button is missing, keep the details private until the maintainers provide a verified confidential channel. Do not post vulnerability details in issues, pull requests or discussions.

Include the affected revision, platform, impact and minimal steps using fictional records. Remove names, birth data, contact identifiers, device paths, tokens, keystores, screenshots with real data, backups and unfiltered logs. Test only in a local environment you control.

## Maintainer checklist

- Enable private reporting and verify it from a non-maintainer account before inviting reports. A link to GitHub documentation does not establish that the feature is enabled.
- Acknowledge privately, reproduce with synthetic inputs, assess affected targets and coordinate a fix and advisory with the reporter.
- Keep development servers on loopback. Use the committed lockfile and inspect current advisories for the build tools, worker, client and Android separately. Do not expose a development server as a public service.
- Review staged content and reachable history before publishing. Ignore rules do not remove prior copies. If a credential is exposed, privately notify its owner and arrange revocation and replacement. Never run untrusted pull requests with signing material or deployment credentials.
- Check [release requirements](docs/RELEASE-CHECKLIST.md) and [privacy practices](PRIVACY.md) before distributing binaries or hosting the app.
