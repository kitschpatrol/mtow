#!/usr/bin/env node

import { log, setDefaultLogOptions } from 'lognow'
import yargs from 'yargs'
import { hideBin } from 'yargs/helpers'
import type { CheckOptions, ProviderName, TierName } from '../lib'
import { bin, version } from '../../package.json' with { type: 'json' }
import { checkLimits, formatReport, providers, setLogger } from '../lib'

setLogger(log)

// Whatever reads the output can stop early, like `head` does
process.stdout.on('error', (error: NodeJS.ErrnoException) => {
	if (error.code !== 'EPIPE') {
		throw error
	}
})

const exitCodes = { error: 2, overLimit: 1 }

const providerNames = Object.keys(providers) as ProviderName[]
const tierNames = [
	...new Set(Object.values(providers).flatMap(({ tiers }) => Object.keys(tiers))),
] as TierName[]

const percentSignPattern = /%$/v

/** Yargs passes false for `--no-warn`, and a string if the value isn't a number. */
function parseWarn(value: unknown): false | number {
	const percentage =
		typeof value === 'string' ? Number(value.replace(percentSignPattern, '')) : value

	if (percentage === false || (typeof percentage === 'number' && !Number.isNaN(percentage))) {
		return percentage
	}

	throw new Error(`Invalid --warn value "${String(value)}". Use a percentage from 1 to 100.`)
}

/** Yargs passes false for `--no-worker`. */
function parseWorker(value: unknown): string | undefined {
	if (value === undefined || typeof value === 'string') {
		return value
	}

	throw new Error('There is no --no-worker option. Leave out --worker instead.')
}

const cliCommandName = Object.keys(bin).at(0)!
const yargsInstance = yargs(hideBin(process.argv))

try {
	await yargsInstance
		.scriptName(cliCommandName)
		// The last value wins, so options in a script can be overridden
		.parserConfiguration({ 'duplicate-arguments-array': false })
		.command(
			'$0 [folder]',
			"Check a build folder against your hosting provider's limits before you deploy.",
			(command) =>
				command
					.positional('folder', {
						defaultDescription: '`dist`, or the output of `cf build` for Cloudflare Workers',
						describe: 'Build folder to check; use `--no-folder` to only check `--worker`',
						type: 'string',
					})
					.option('provider', {
						alias: 'p',
						choices: providerNames,
						default: 'cloudflare-workers' as const,
						description: 'Where the site is hosted',
						requiresArg: true,
					})
					.option('tier', {
						alias: 't',
						choices: tierNames,
						default: 'free' as const,
						description: 'Hosting plan; each provider has its own, but all have `free`',
						requiresArg: true,
					})
					.option('warn', {
						coerce: parseWarn,
						default: 80,
						description: 'Percentage of a limit to start warning at; disable with `--no-warn`',
						requiresArg: true,
					})
					.option('strict', {
						default: false,
						description: 'Exit with an error if there are warnings',
						type: 'boolean',
					})
					.option('worker', {
						coerce: parseWorker,
						description:
							'File or folder with the bundled Worker code, if `cf build` did not create it',
						requiresArg: true,
						type: 'string',
					})
					.option('json', {
						default: false,
						description: 'Output the report as JSON',
						type: 'boolean',
					})
					.option('verbose', {
						default: false,
						description: 'Run with verbose logging',
						type: 'boolean',
					}),
			async ({ folder, json, provider, strict, tier, verbose, warn, worker }) => {
				setDefaultLogOptions({ name: cliCommandName, verbose })
				const options = { folder, provider, strict, tier, warn, worker }
				// Any tier is possible here, and `checkLimits` rejects the ones that the provider doesn't have
				const report = await checkLimits(options as CheckOptions)
				const output = json
					? JSON.stringify(report, undefined, process.stdout.isTTY ? 2 : undefined)
					: formatReport(report)

				process.stdout.write(`${output}\n`)
				process.exitCode = report.ok ? 0 : exitCodes.overLimit
			},
		)
		.alias('h', 'help')
		.version(version)
		.alias('v', 'version')
		.help()
		.strict()
		.fail((message, error: Error | undefined) => {
			throw error ?? new Error(`${message}\nRun ${cliCommandName} --help for usage.`)
		})
		.wrap(process.stdout.isTTY ? Math.min(120, yargsInstance.terminalWidth()) : 0)
		.parse()
} catch (error) {
	process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`)
	process.exitCode = exitCodes.error
}
