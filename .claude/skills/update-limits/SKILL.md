---
name: update-limits
description: Check the hosting limits in src/lib/limits.json against each provider's current documentation, and update what changed. Use when asked to update, refresh, verify, or audit limits, or to add a hosting provider or tier. Runs unattended. Does not commit or release.
argument-hint: '[provider ...]'
---

# Update hosting limits

`src/lib/limits.json` holds every limit that mtow knows, with a link to the documentation that states it. Bring it up to date with what the providers publish today.

Check every provider in the file, or only the ones named in the arguments. If an argument names a provider that isn't in the file, research it and add it.

## The limits file

Each key is a provider's name on the command line, like `cloudflare-workers`. The types in `src/lib/providers.ts` document every field. The rules that matter most:

- `tiers` maps a short id to the plan's current name. There is always a `free` tier, and it's the default. Combine paid plans that share the same limits only if they already are.
- `max` is one value if all tiers share it, or an object with a value per tier. Leave a tier out if its plan has no such limit.
- Counts are numbers. Sizes are strings with a unit, like `"25 MiB"`.
- `source` is the page that states the number, with an anchor to the closest heading.
- `advisory: true` marks a limit that the provider only recommends, or that doesn't apply to every way of deploying. Going over it is a warning, not a failure. Don't add it to a limit that the documentation states as a maximum, even if the provider enforces it loosely or deploys the site without what's over it, like extra redirects.
- `note` explains what the documentation leaves out, like a unit that turned out to be binary. Reports print it when a build is close to or over the limit, so write it for someone who has to fix their build, and keep it to a sentence or two.
- `ignore` and `ignoreFile` describe files the provider doesn't upload or count. `countsFolders` is for providers that count a folder as a file.

## Steps

1. Read `src/lib/limits.json` and `src/lib/providers.ts`.
2. For each provider, open every `source` and compare the page with the file. Read the page itself. Search result summaries, blog posts, and your own memory are often out of date, so only use them to find pages.
3. Look for what the file can't tell you:
   - Plans that were added, renamed, or retired
   - Limits that now depend on the plan, or no longer do
   - New limits that fit an existing `LimitName`
   - Pages that moved, and anchors that no longer exist
   - Products that were replaced or shut down
4. Check the provider's changelog or its open source CLI when a page is vague about units, about which files count, or about what happens over the limit. Download anything you need outside the repository.
5. Edit the file. Before you change a number, find the new one in the provider's own documentation or source code. If two official sources disagree, use the lower number and explain it in `note`.
6. If anything changed, run `pnpm fix`, `pnpm lint`, and `pnpm test`, and fix what they report. `pnpm fix` also updates the table of limits in the readme. If a limit in the readme's text or in a test changed, update that too.
7. Report what you did.

## Judgment calls

- **Units:** Providers often write "MB" for 1024-based sizes. Use `MiB` or `GiB` only if an error message, source code, or the documentation shows that the limit is binary. Otherwise use the unit as written, which is the lower number.
- **Unreachable pages:** Leave the entry as it is and say so in the report. A page that fails to load isn't evidence that a limit changed.
- **Removed limits:** Remove a limit only if the documentation says it's gone, or if the page was clearly rewritten without it and no other official page has it.
- **New limit types:** A limit that needs a new `LimitName` also needs code to measure it. Describe it in the report instead of adding it, unless you were asked to.
- **New providers:** Unless you were asked for one, suggest new providers in the report instead of adding them. A good candidate has a free plan, documents a limit on the number or size of files, and is popular enough that people will look for it.

## If nothing changed

Leave every file untouched, including formatting and wording. This skill runs on a schedule that opens a pull request for any difference, so an unnecessary edit costs a review.

## Report

End with a short summary, which becomes the pull request's description:

- Each change with the old value, the new value, and a link to the page that states it
- Anything you couldn't verify, and why
- Suggestions for new limits or providers, if you found any

Don't commit, push, or change the package version.
