# mtow

<!-- badges -->

[![NPM Package @kitschpatrol/mtow](https://img.shields.io/npm/v/@kitschpatrol/mtow.svg)](https://www.npmjs.com/package/@kitschpatrol/mtow)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](https://opensource.org/license/mit)
[![CI](https://github.com/kitschpatrol/mtow/actions/workflows/ci.yml/badge.svg)](https://github.com/kitschpatrol/mtow/actions/workflows/ci.yml)
[![Homebrew](https://img.shields.io/badge/Homebrew-kitschpatrol%2Ftap%2Fmtow-FBB040?logo=homebrew&logoColor=white)](https://github.com/kitschpatrol/homebrew-tap/blob/HEAD/Formula/mtow.rb)

<!-- /badges -->

<!-- short-description -->

**CLI tool and TypeScript library to make sure your build is within platform limits before deployment.**

<!-- /short-description -->

## Overview

This is a trivial little utility to check if a project's build artifacts fit within platform requirements before deployment.

The name is borrowed from aviation's [maximum takeoff weight](https://en.wikipedia.org/wiki/Maximum_takeoff_weight) (MTOW).

Web platform providers impose similar constraints: maximum file counts, sizes, etc., which vary across pricing tiers and over time.

MTOW centralizes a script I found myself maintaining copies of in a bunch of different projects. Many deployment tools will do this kind of check during deployment, but I often want to know if (and why) a failure is imminent before attempting deployment.

It scans your build folder, compares it to your host's limits, and tells you which files are over:

```txt
Cloudflare Workers (Free)
1,204 files, 96.4 MiB in dist

✓ Files         1,204 of 20,000 (6%)
✗ Largest file  31.2 MiB of 25 MiB (124%)
    31.2 MiB  videos/intro.mp4
    22.8 MiB  models/plane.glb

Over 1 limit.
See https://developers.cloudflare.com/workers/platform/limits/#static-assets
```

You can invoke it via CLI, or embed it in a build process via a TypeScript API or the [unplugin-mtow](https://github.com/kitschpatrol/unplugin-mtow) build plugin.

It checks:

- The number of files, in total or per folder
- The size of each file, and of the whole site
- The number and length of rules in `_headers` and `_redirects` files, on hosts that limit them
- The size of the bundled code in a Cloudflare Worker, and of its source maps

It supports a variety of platforms and tiers:

<!-- platforms -->

- Cloudflare Workers\
  _Free, Paid_
- Cloudflare Pages\
  _Free, Pro, Business, and Enterprise_
- Netlify\
  _Free, Personal, Pro, Enterprise_
- GitHub Pages\
  _Free, Pro, Team, Enterprise Cloud_
- GitLab Pages\
  _Free, Premium, Ultimate_
- Vercel\
  _Hobby, Pro, Enterprise_
- Firebase Hosting\
  _Spark, Blaze_
- Azure Static Web Apps\
  _Free, Standard_
- AWS Amplify\
  _Basic, Pro, Pro Plus_
- Railway\
  _Free, Hobby, Pro, Enterprise_
- Surge\
  _Free, Pro_
- Neocities\
  _Free, Supporter_
- itch.io\
  _Free_

<!-- /platforms -->

If you just want to check your site as part of your bundler's build process in a web project, take a look at the [unplugin-mtow](https://github.com/kitschpatrol/unplugin-mtow) project.

## Getting started

<!-- dependencies -->

### Dependencies

- [Node.js](https://nodejs.org/) 24.16.0 or newer (specifically `^24.16.0 || >=26.3.0`)

<!-- /dependencies -->

<!-- install({ dev: true }) -->

### Installation

There are several ways to install @kitschpatrol/mtow depending on how you're planning to use it:

#### CLI

Run it once without installing:

```sh
npx @kitschpatrol/mtow
```

Or install it globally with Homebrew:

```sh
brew install kitschpatrol/tap/mtow
```

Or install it globally with npm:

```sh
npm install --global @kitschpatrol/mtow
```

#### Library

Add it to your project as a development dependency to import the TypeScript API. This also puts the `mtow` CLI on your project's path:

```sh
npm install --save-dev @kitschpatrol/mtow
```

<!-- /install -->

## Usage

### CLI

Run it between your build and your deployment. For a site on Cloudflare Workers' free plan, it doesn't need any options:

```sh
mtow
```

Pass the build folder if it isn't `dist`, and the provider and tier if they're different:

```sh
mtow build --provider vercel --tier pro
```

A script in your `package.json` is a good place to keep the options:

```json
{
  "scripts": {
    "build": "vite build",
    "deploy": "pnpm build && mtow --tier paid && wrangler deploy"
  }
}
```

If you deploy with `cf`, use `cf build && mtow && cf deploy --prebuilt`.

<!-- cli-help({ heading: false, headingLevel: 3 }) -->

#### Command: `mtow`

Check a build folder against your hosting provider's limits before you deploy.

Usage:

```txt
mtow [folder]
```

| Positional Argument | Description                                                       | Type     | Default                                                    |
| ------------------- | ----------------------------------------------------------------- | -------- | ---------------------------------------------------------- |
| `folder`            | Build folder to check; use `--no-folder` to only check `--worker` | `string` | `dist`, or the output of `cf build` for Cloudflare Workers |

| Option               | Description                                                                  | Type                                                                                                                                                                                                                | Default                |
| -------------------- | ---------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------- |
| `--provider`<br>`-p` | Where the site is hosted                                                     | `"cloudflare-workers"` `"cloudflare-pages"` `"netlify"` `"github-pages"` `"gitlab-pages"` `"vercel"` `"firebase-hosting"` `"azure-static-web-apps"` `"aws-amplify"` `"railway"` `"surge"` `"neocities"` `"itch-io"` | `"cloudflare-workers"` |
| `--tier`<br>`-t`     | Hosting plan; each provider has its own, but all have `free`                 | `"free"` `"paid"` `"personal"` `"pro"` `"enterprise"` `"team"` `"premium"` `"ultimate"` `"blaze"` `"standard"` `"pro-plus"` `"hobby"` `"supporter"`                                                                 | `"free"`               |
| `--warn`             | Percentage of a limit to start warning at; disable with `--no-warn`          |                                                                                                                                                                                                                     | `80`                   |
| `--strict`           | Exit with an error if there are warnings                                     | `boolean`                                                                                                                                                                                                           | `false`                |
| `--worker`           | File or folder with the bundled Worker code, if `cf build` did not create it | `string`                                                                                                                                                                                                            |                        |
| `--json`             | Output the report as JSON                                                    | `boolean`                                                                                                                                                                                                           | `false`                |
| `--verbose`          | Run with verbose logging                                                     | `boolean`                                                                                                                                                                                                           | `false`                |
| `--help`<br>`-h`     | Show help                                                                    | `boolean`                                                                                                                                                                                                           |                        |
| `--version`<br>`-v`  | Show version number                                                          | `boolean`                                                                                                                                                                                                           |                        |

<!-- /cli-help -->

#### Exit codes

| Code | Meaning                                                                           |
| ---- | --------------------------------------------------------------------------------- |
| `0`  | Nothing failed. There may be warnings.                                            |
| `1`  | The build is over a limit, or there are warnings and `--strict` is on.            |
| `2`  | The check couldn't run, because of an invalid option or because there's no build. |

#### Examples

Start warning at 90% of a limit instead of 80%:

```sh
mtow --warn 90
```

Turn off all warnings. This also skips the limits marked with \* [below](#limits), so it doesn't work for Vercel, where that's all of them:

```sh
mtow --no-warn
```

Fail on warnings too, for example in CI:

```sh
mtow --strict
```

Include the size of a Worker that Wrangler bundled:

```sh
wrangler deploy --dry-run --outdir build && mtow --worker build
```

Only check a Worker, even if there's a `dist` folder:

```sh
mtow --no-folder --worker build
```

List the files that are too large with [jq](https://jqlang.org):

```sh
mtow --json | jq -r '.checks[] | select(.limit == "fileSize") | . as $check | .usage[] | select(.value > $check.max) | .path'
```

### Library

#### API

- `checkLimits(options)` checks a build and returns a `Report`. It throws an error if there's nothing to check or if an option is invalid, but not if the build is over a limit.
- `formatReport(report)` turns a report into the text that the CLI prints.
- `formatSummary(report)` turns a report into a single line, for logs.
- `validateOptions(options)` throws an error if an option of `checkLimits` is invalid. It doesn't need a build, so you can call it before you start one.
- `providers` has every known provider with its tiers, limits, and links to documentation.
- `setLogger(logger)` sends log messages to your own logger.

The options of `checkLimits` have the same names and defaults as the CLI's:

| Option     | Type              | Default                | Description                                                                                                      |
| ---------- | ----------------- | ---------------------- | ---------------------------------------------------------------------------------------------------------------- |
| `folder`   | `string \| false` | `'dist'`               | Build folder to check, or `false` to only check `worker`. See [which folder it checks](#which-folder-it-checks). |
| `provider` | `ProviderName`    | `'cloudflare-workers'` | Where the site is hosted.                                                                                        |
| `tier`     | `TierName`        | `'free'`               | Hosting plan.                                                                                                    |
| `warn`     | `number \| false` | `80`                   | Percentage of a limit to start warning at, or `false` for no warnings.                                           |
| `strict`   | `boolean`         | `false`                | Count warnings as failures.                                                                                      |
| `worker`   | `string`          |                        | File or folder with bundled Worker code.                                                                         |

#### Examples

Stop a build script if the site is too heavy:

```ts
import { checkLimits, formatReport } from '@kitschpatrol/mtow'

const report = await checkLimits({ folder: 'dist', provider: 'github-pages' })

if (!report.ok) {
  throw new Error(formatReport(report))
}
```

Do something with each file over the limit:

```ts
import { checkLimits } from '@kitschpatrol/mtow'

const { checks } = await checkLimits({ tier: 'paid' })

for (const { limit, max, usage } of checks) {
  if (limit === 'fileSize') {
    for (const { path, value } of usage) {
      if (value > max) {
        console.log(`${path} is ${value - max} bytes too large`)
      }
    }
  }
}
```

## Limits

Each limit links to its source. Going over a limit marked with \* is a warning instead of a failure, because it's a recommendation or only applies to some ways of deploying.

<!-- limits -->

| Provider                                         | Tiers                                         | Files                                                                                                       | File size                                                                                                                                 | Total size                                                                                                   | Other limits                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| ------------------------------------------------ | --------------------------------------------- | ----------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Cloudflare Workers<br>`cloudflare-workers`       | `free`                                        | [20,000](https://developers.cloudflare.com/workers/platform/limits/#static-assets)                          | [25 MiB](https://developers.cloudflare.com/workers/platform/limits/#static-assets)                                                        |                                                                                                              | [100 dynamic redirects](https://developers.cloudflare.com/workers/platform/limits/#static-assets)<br>[2,000 characters per header](https://developers.cloudflare.com/workers/platform/limits/#static-assets)<br>[100 header rules](https://developers.cloudflare.com/workers/platform/limits/#static-assets)<br>[1,000 characters per redirect](https://developers.cloudflare.com/workers/platform/limits/#static-assets)<br>[60 MiB of source maps](https://developers.cloudflare.com/workers/observability/source-maps/#limits)\*<br>[2,000 static redirects](https://developers.cloudflare.com/workers/platform/limits/#static-assets)<br>[64 MiB of Worker code](https://developers.cloudflare.com/workers/platform/limits/#worker-size) |
| Cloudflare Workers<br>`cloudflare-workers`       | `paid`                                        | [100,000](https://developers.cloudflare.com/workers/platform/limits/#static-assets)                         | [25 MiB](https://developers.cloudflare.com/workers/platform/limits/#static-assets)                                                        |                                                                                                              | [100 dynamic redirects](https://developers.cloudflare.com/workers/platform/limits/#static-assets)<br>[2,000 characters per header](https://developers.cloudflare.com/workers/platform/limits/#static-assets)<br>[100 header rules](https://developers.cloudflare.com/workers/platform/limits/#static-assets)<br>[1,000 characters per redirect](https://developers.cloudflare.com/workers/platform/limits/#static-assets)<br>[60 MiB of source maps](https://developers.cloudflare.com/workers/observability/source-maps/#limits)\*<br>[2,000 static redirects](https://developers.cloudflare.com/workers/platform/limits/#static-assets)<br>[64 MiB of Worker code](https://developers.cloudflare.com/workers/platform/limits/#worker-size) |
| Cloudflare Pages<br>`cloudflare-pages`           | `free`                                        | [20,000](https://developers.cloudflare.com/pages/platform/limits/#files)                                    | [25 MiB](https://developers.cloudflare.com/pages/platform/limits/#file-size)                                                              |                                                                                                              | [100 dynamic redirects](https://developers.cloudflare.com/pages/platform/limits/#redirects)<br>[2,000 characters per header](https://developers.cloudflare.com/pages/platform/limits/#headers)<br>[100 header rules](https://developers.cloudflare.com/pages/platform/limits/#headers)<br>[1,000 characters per redirect](https://developers.cloudflare.com/pages/platform/limits/#redirects)<br>[2,000 static redirects](https://developers.cloudflare.com/pages/platform/limits/#redirects)                                                                                                                                                                                                                                                |
| Cloudflare Pages<br>`cloudflare-pages`           | `paid`                                        | [100,000](https://developers.cloudflare.com/pages/platform/limits/#files)                                   | [25 MiB](https://developers.cloudflare.com/pages/platform/limits/#file-size)                                                              |                                                                                                              | [100 dynamic redirects](https://developers.cloudflare.com/pages/platform/limits/#redirects)<br>[2,000 characters per header](https://developers.cloudflare.com/pages/platform/limits/#headers)<br>[100 header rules](https://developers.cloudflare.com/pages/platform/limits/#headers)<br>[1,000 characters per redirect](https://developers.cloudflare.com/pages/platform/limits/#redirects)<br>[2,000 static redirects](https://developers.cloudflare.com/pages/platform/limits/#redirects)                                                                                                                                                                                                                                                |
| Netlify<br>`netlify`                             | `free`<br>`personal`<br>`pro`<br>`enterprise` |                                                                                                             | [10 MB](https://docs.netlify.com/build/configure-builds/troubleshooting-tips/#large-files-or-sites)\*                                     |                                                                                                              | [54,000 files per folder](https://docs.netlify.com/deploy/deploy-overview/#how-atomic-deploys-work)<br>[10,000 redirects](https://docs.netlify.com/manage/routing/redirects/overview/)\*                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| GitHub Pages<br>`github-pages`                   | `free`<br>`pro`<br>`team`<br>`enterprise`     |                                                                                                             | [100 MiB](https://docs.github.com/en/repositories/working-with-files/managing-large-files/about-large-files-on-github#file-size-limits)\* | [1 GiB](https://docs.github.com/en/pages/getting-started-with-github-pages/github-pages-limits#usage-limits) |                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| GitLab Pages<br>`gitlab-pages`                   | `free`<br>`premium`<br>`ultimate`             | [200,000](https://docs.gitlab.com/administration/instance_limits/#number-of-files-per-gitlab-pages-website) |                                                                                                                                           | [1 GiB](https://docs.gitlab.com/user/project/pages/#maximum-size-of-a-pages-site)                            | [1,000 redirects](https://docs.gitlab.com/user/project/pages/redirects/)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| Vercel<br>`vercel`                               | `free`                                        | [5,000](https://vercel.com/docs/limits#files)\*                                                             | [100 MB](https://vercel.com/docs/limits#static-file-uploads)\*                                                                            | [100 MB](https://vercel.com/docs/limits#static-file-uploads)\*                                               |                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| Vercel<br>`vercel`                               | `pro`                                         | [15,000](https://vercel.com/docs/limits#files)\*                                                            |                                                                                                                                           | [1 GB](https://vercel.com/docs/limits#static-file-uploads)\*                                                 |                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| Vercel<br>`vercel`                               | `enterprise`                                  | [15,000](https://vercel.com/docs/limits#files)\*                                                            |                                                                                                                                           |                                                                                                              |                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| Firebase Hosting<br>`firebase-hosting`           | `free`                                        |                                                                                                             | [2 GB](https://firebase.google.com/docs/hosting/usage-quotas-pricing#hosting-storage)                                                     | [10 GB](https://firebase.google.com/docs/hosting/usage-quotas-pricing#storage-quota)                         |                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| Firebase Hosting<br>`firebase-hosting`           | `blaze`                                       |                                                                                                             | [2 GB](https://firebase.google.com/docs/hosting/usage-quotas-pricing#hosting-storage)                                                     |                                                                                                              |                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| Azure Static Web Apps<br>`azure-static-web-apps` | `free`                                        | [15,000](https://learn.microsoft.com/en-us/azure/static-web-apps/quotas)                                    |                                                                                                                                           | [250 MiB](https://learn.microsoft.com/en-us/azure/static-web-apps/quotas)                                    |                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| Azure Static Web Apps<br>`azure-static-web-apps` | `standard`                                    | [15,000](https://learn.microsoft.com/en-us/azure/static-web-apps/quotas)                                    |                                                                                                                                           | [500 MiB](https://learn.microsoft.com/en-us/azure/static-web-apps/quotas)                                    |                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| AWS Amplify<br>`aws-amplify`                     | `free`<br>`pro`<br>`pro-plus`                 | [10,000](https://docs.aws.amazon.com/amplify/latest/userguide/quotas-chapter.html)                          | [100 MiB](https://docs.aws.amazon.com/amplify/latest/userguide/quotas-chapter.html)                                                       | [1 GiB](https://docs.aws.amazon.com/amplify/latest/userguide/quotas-chapter.html)                            |                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| Railway<br>`railway`                             | `free`<br>`hobby`<br>`pro`<br>`enterprise`    |                                                                                                             | [25 MiB](https://docs.railway.com/websites#limits-and-pricing)                                                                            | [1 GiB](https://docs.railway.com/websites#limits-and-pricing)                                                |                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| Surge<br>`surge`                                 | `free`<br>`pro`                               | [10,100](https://surge.sh/docs/cli/publishing)                                                              |                                                                                                                                           | [450 MB](https://surge.sh/docs/cli/publishing)                                                               |                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| Neocities<br>`neocities`                         | `free`                                        | [15,000](https://github.com/neocities/neocities/blob/master/models/site.rb)                                 | [100 MB](https://neocities.org/api#upload)                                                                                                | [1 GB](https://neocities.org/supporter)                                                                      |                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| Neocities<br>`neocities`                         | `supporter`                                   | [100,000](https://github.com/neocities/neocities/blob/master/models/site.rb)                                | [100 MB](https://neocities.org/api#upload)                                                                                                | [50 GB](https://neocities.org/supporter)                                                                     |                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| itch.io<br>`itch-io`                             | `free`                                        | [1,000](https://itch.io/docs/creators/html5#zip-file-requirements)                                          | [200 MB](https://itch.io/docs/creators/html5#zip-file-requirements)                                                                       | [500 MB](https://itch.io/docs/creators/html5#zip-file-requirements)                                          |                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |

<!-- /limits -->

Some limits have a note about when they apply, or about how the documentation differs from what the host enforces. Reports include it if your build is close to or over the limit, and [`limits.json`](src/lib/limits.json) has all of them.

Hosts change their limits without much notice, so a [GitHub Actions workflow](.github/workflows/update-limits.yml) runs an [agent skill](.claude/skills/update-limits/SKILL.md) every month that checks each source and opens a pull request if something changed. To run it yourself, invoke the `/update-limits` skill, or `/update-limits netlify` for a single provider.

If you know about a change before the skill does, please [open an issue](https://github.com/kitschpatrol/mtow/issues).

## Background

### Implementation notes

#### Which folder it checks

By default, mtow checks the `dist` folder in the current directory. For Cloudflare Workers, it first looks for the build output that `cf build` and version 2 of Cloudflare's Vite plugin create in `.cloudflare/output`, which has both the static assets and the bundled code. If there are several Workers, it checks the default one and mentions the others. To check one of those, pass its folder:

```sh
mtow .cloudflare/output/v1/workers/api
```

Version 1 of the Vite plugin puts the static assets and the code of each Worker in separate folders in `dist`, so pass both:

```sh
mtow dist/client --worker dist/my_worker
```

#### Which files count

Files that a host doesn't upload don't count toward its limits. That includes `_headers` and `_redirects` on Cloudflare, most hidden files on Netlify, and anything listed in an ignore file like `.assetsignore` that's in the build folder. If you've configured your host to skip other files, mtow doesn't know about it.

Links count as the files and folders they point to. A few hosts count folders as files, so mtow does too for those.

#### Redirects on Cloudflare

Cloudflare has separate limits for static redirects and for dynamic ones, which have a `*` or a `:placeholder` in their path. Every rule after the first dynamic one counts as dynamic, even if it looks static, so put your static redirects first. Cloudflare ignores the rules over the limit without failing the deployment, which makes them easy to miss.

#### Worker size

Cloudflare used to limit the compressed size of a Worker. The limit is now on the size before compression and it's the same for all plans, so that's what mtow measures. Source maps don't count toward it, but they have a limit of their own. Wrangler and `cf deploy` upload them by default.

In `.cloudflare/output`, mtow only counts the files that `cf deploy` uploads: JavaScript, source maps, and other modules that are listed in the Worker's manifest. Build tools often leave images and styles there too, which Cloudflare ignores.

### Similar projects

- [deploy-limits](https://github.com/MOHAMMADHMEAD/deploy-limits) also checks a build against the limits of several hosts.
- [Size Limit](https://github.com/ai/size-limit) and [bundlewatch](https://github.com/bundlewatch/bundlewatch) compare your JavaScript to a performance budget that you set yourself.

## Maintainers

[kitschpatrol](https://github.com/kitschpatrol)

<!-- contributing -->

## Contributing

[Issues](https://github.com/kitschpatrol/mtow/issues) are welcome and appreciated.

Please open an issue to discuss changes before submitting a pull request. Unsolicited PRs are unlikely to be merged.

This repository uses [ksc](https://github.com/kitschpatrol/shared-config) to handle linting and formatting with the usual tools, plus [mdat](https://github.com/kitschpatrol/mdat) for readme placeholder expansion, [chagent](https://github.com/kitschpatrol/chagent) to maintain the [changelog](changelog.md), and [brewpub](https://github.com/kitschpatrol/brewpub) to publish the Homebrew formula.

<!-- /contributing -->

<!-- license -->

## License

[MIT](license.txt) © [Eric Mika](https://ericmika.com)

<!-- /license -->
