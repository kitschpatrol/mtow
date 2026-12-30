# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

Entries are drafted with LLM assistance via [Chagent](https://github.com/kitschpatrol/chagent).

## [1.0.0] - 2026-12-30

### Added

- Initialize `mtow` from the `cli+library` template of [@kitschpatrol/create-project](https://github.com/kitschpatrol/create-project).
- Provide the `mtow` CLI and an ESM library with TypeScript declarations as `@kitschpatrol/mtow` for Node.js `^24.16.0 || >=26.3.0`.
- Check builds before deployment with `mtow [folder]`. Select a hosting provider and plan with `--provider` (`-p`) and `--tier` (`-t`), defaulting to Cloudflare Workers' free tier.
- Include limits by plan for Cloudflare Workers, Cloudflare Pages, Netlify, GitHub Pages, GitLab Pages, Vercel, Firebase Hosting, Azure Static Web Apps, AWS Amplify, Railway, Surge, Neocities, and itch.io.
- Check total and per-folder file counts, individual file sizes, and total site size using each provider's units, ignore rules, and supported ignore files. Count folders toward limits on Netlify, GitLab Pages, and Neocities.
- Follow links to files and folders during scans, skip broken or circular links with a warning, and tolerate files and nested folders disappearing during a build.
- Check rule counts and line lengths in `_headers` and `_redirects` where applicable, including Cloudflare's separate limits for static and dynamic redirects.
- Look for the default Cloudflare Worker in `.cloudflare/output` before falling back to `dist`. Identify other Workers that can be checked by passing their folders.
- Measure uncompressed Worker code and source maps separately, using the Worker manifest to count only files Cloudflare uploads. Accept a separate bundle with `--worker` and check it alone with `--no-folder`.
- Warn at 80% of a limit by default and treat advisory limits as warnings even when exceeded. Adjust the threshold with `--warn`, disable warnings and skip advisory limits with `--no-warn`, or fail on warnings with `--strict`.
- Report usage against each limit, highlighting the largest files and folders, offending rule lines, and small overages that rounding would hide. Include relevant provider notes and documentation links for warnings and failures.
- Support machine-readable reports with `--json` and verbose logging to stderr with `--verbose`. Exit with `0` on success, `1` on a failed check, or `2` when invalid options or missing build output prevent a check.
- Export `checkLimits()` to return a typed `Report` with individual checks and usage details, and `validateOptions()` to catch invalid options before a build starts. Set `folder` to `false` to check only a Worker.
- Expose the `providers` catalog and public types for options, providers, tiers, limits, checks, statuses, reports, and usage. Restrict `CheckOptions` and `TierName<ProviderName>` to the selected provider's tiers.
- Export `formatReport()` for CLI-style reports, `formatSummary()` for single-line build logs, and `setLogger()` for custom logging.

### Documentation

- Document installation with npm and Homebrew, one-off use with `npx`, CLI options and exit codes, and the TypeScript API. Include examples for deployment scripts, Worker builds, and filtering JSON reports with `jq`.
- Generate the supported platforms, tiers, and linked limits table from `limits.json`. Explain advisory limits, build discovery, file counting, Cloudflare redirect ordering, and Worker and source map sizes.

### Maintenance

- Set up a shared `tsdown` build for the CLI and library, linting, cross-platform CI, dependency and link checks, and releases to npm, GitHub, and the `kitschpatrol/tap` Homebrew tap.
- Add Vitest coverage for the CLI, library, provider data, file scanning, rule parsing, and report formatting, plus a benchmark for checking 20,000 files.
- Use `ignore` for file exclusions and `lognow` 0.9.1 for terminal-aware logging. Keep `@types/node` and `@types/yargs` in development dependencies and override `domutils` and `minimatch` for contributor tooling.
- Add the `/update-limits` skill and a monthly GitHub Actions workflow to compare hosting limits with provider documentation and open a pull request when they change.

[1.0.0]: https://github.com/kitschpatrol/mtow/releases/tag/v1.0.0
