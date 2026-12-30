import type { Usage } from './measure'
import type { LimitName, ProviderName, ResolvedLimit, TierName } from './providers'
import { findBuild } from './build'
import { log } from './log'
import { measureFolder, measureWorker } from './measure'
import { getLimits, providers } from './providers'

type BuildOptions = {
	/**
	 * Build folder to check, `.cloudflare/output`, or a Worker's folder in it.
	 *
	 * Defaults to `dist`. For Cloudflare Workers, the default Worker in
	 * `.cloudflare/output` comes first if there is one. False only checks
	 * `worker`.
	 */
	folder?: false | string | undefined
	/**
	 * Count warnings as failures.
	 *
	 * @default false
	 */
	strict?: boolean | undefined
	/**
	 * Percentage of a limit to start warning at. False turns off all warnings,
	 * and skips limits that are only recommendations or don't always apply.
	 *
	 * @default 80
	 */
	warn?: false | number | undefined
	/**
	 * File or folder with the bundled Worker code. Only needed if it isn't in
	 * `.cloudflare/output`.
	 */
	worker?: string | undefined
}

const defaults = { provider: 'cloudflare-workers', tier: 'free', warn: 80 } as const

type ProviderOptions<Name extends ProviderName> = {
	/**
	 * Where the site is hosted.
	 *
	 * @default 'cloudflare-workers'
	 */
	provider: Name
	/**
	 * Hosting plan. The tiers depend on the provider, but there's always a free
	 * one.
	 *
	 * @default 'free'
	 */
	tier?: TierName<Name> | undefined
}

type DefaultProviderOptions = Pick<ProviderOptions<typeof defaults.provider>, 'tier'> & {
	provider?: undefined
}

export type CheckOptions = BuildOptions &
	(DefaultProviderOptions | { [Name in ProviderName]: ProviderOptions<Name> }[ProviderName])

/** How a value compares to a limit. */
export type Status = 'fail' | 'pass' | 'warn'

/** The result of comparing a build to one limit. */
export type Check = {
	/** The highest value found, or the total for limits on the whole build. */
	actual: number
	limit: LimitName
	/** The highest value the provider accepts. Bytes for sizes. */
	max: number
	/** When the limit applies, or what the documentation leaves out. */
	note?: string | undefined
	/** Documentation that states the limit. */
	source: string
	status: Status
	/**
	 * What to look at if the check didn't pass, highest value first.
	 *
	 * This is every file or line close to or over a limit of its own. For limits
	 * on the whole build, it's up to ten files or folders that use the most.
	 * Folders include their subfolders.
	 */
	usage: Usage[]
}

export type Report = {
	checks: Check[]
	/** Number of files the provider counts. */
	fileCount: number
	/** Absolute path of the checked folder, unless there's only a Worker. */
	folder: string | undefined
	/** Whether the build is ready to deploy. */
	ok: boolean
	provider: ProviderName
	tier: TierName
	/** Bytes in the files the provider counts. */
	totalSize: number
	/** Absolute path of the checked Worker code, if there is any. */
	worker: string | undefined
}

/** Find the limits to check, and reject options that are invalid. */
function resolveLimits({
	folder,
	provider = defaults.provider,
	tier = defaults.tier,
	warn = defaults.warn,
	worker,
}: BuildOptions & {
	provider?: ProviderName | undefined
	tier?: TierName | undefined
}): ResolvedLimit[] {
	// Empty paths would resolve to the current directory
	if (folder === '') {
		throw new Error('The path of the build folder is empty.')
	}

	if (worker === '') {
		throw new Error('The path of the Worker is empty.')
	}

	if (warn !== false && (!(warn > 0) || !(warn <= 100))) {
		throw new Error(
			`Invalid warning threshold "${warn}". Use a percentage from 1 to 100, or false.`,
		)
	}

	const limits = getLimits(provider, tier).filter(({ isAdvisory }) => warn !== false || !isAdvisory)
	const { name } = providers[provider]

	if (limits.length === 0) {
		throw new Error(
			`Every limit for ${name} is only a warning, so there's nothing to check without them.`,
		)
	}

	if (worker !== undefined && limits.every((limit) => limit.name !== 'workerSize')) {
		throw new Error(`${name} has no limit on the size of a Worker.`)
	}

	return limits
}

/**
 * Check options without a build, to find mistakes before a long build starts.
 * Doesn't look for `folder` or `worker`, since they might not exist yet.
 *
 * @throws {Error} If an option is invalid
 */
export function validateOptions(options: CheckOptions): void {
	resolveLimits(options)
}

function getStatus(
	value: number,
	{ isAdvisory, max }: ResolvedLimit,
	warn: false | number,
): Status {
	if (!isAdvisory && value > max) {
		return 'fail'
	}

	return warn !== false && value * 100 >= max * warn ? 'warn' : 'pass'
}

/**
 * Compare a build to the limits of a hosting provider.
 *
 * @throws {Error} If an option is invalid, or if there's nothing to check
 */
export async function checkLimits(options: CheckOptions = {}): Promise<Report> {
	const {
		folder,
		provider = defaults.provider,
		strict = false,
		tier = defaults.tier,
		warn = defaults.warn,
		worker,
	} = options

	const limits = resolveLimits({ folder, provider, tier, warn, worker })
	const build = await findBuild(provider, folder, worker)
	log.debug(`Checking ${[build.folder, build.worker].filter(Boolean).join(' and ')}`)

	const site =
		build.folder === undefined ? undefined : await measureFolder(build.folder, providers[provider])
	if (site?.fileCount === 0 && build.worker === undefined) {
		throw new Error(`No files to deploy in ${build.folder}`)
	}

	const measurements = {
		...site?.measurements,
		...(build.worker !== undefined && (await measureWorker(build.worker, build.isModule))),
	}

	const checks = limits.flatMap((limit): Check[] => {
		const { max, name, note, source } = limit
		const measurement = measurements[name]
		if (measurement === undefined) {
			return []
		}

		const { actual, findUsage } = measurement
		const status = getStatus(actual, limit, warn)
		const usage =
			status === 'pass' ? [] : findUsage(max, (value) => getStatus(value, limit, warn) !== 'pass')
		return [{ actual, limit: name, max, note, source, status, usage }]
	})

	return {
		checks,
		fileCount: site?.fileCount ?? 0,
		folder: build.folder,
		ok: checks.every(({ status }) => status === 'pass' || (status === 'warn' && !strict)),
		provider,
		tier,
		totalSize: measurements.totalSize?.actual ?? 0,
		worker: build.worker,
	}
}
