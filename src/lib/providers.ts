import data from './limits.json' with { type: 'json' }
import { parseSize } from './size'

/** A hosting provider in the limits file, like `cloudflare-workers`. */
export type ProviderName = keyof typeof data

/**
 * A plan of one provider in the limits file, or of any provider by default.
 * Every provider has a `free` tier.
 */
export type TierName<Name extends ProviderName = ProviderName> = {
	[Key in Name]: keyof (typeof data)[Key]['tiers']
}[Name]

/** Something a provider limits. */
export type LimitName =
	| 'dynamicRedirects'
	| 'fileCount'
	| 'fileSize'
	| 'folderFileCount'
	| 'headerLength'
	| 'headerRules'
	| 'redirectLength'
	| 'redirectRules'
	| 'sourceMapSize'
	| 'staticRedirects'
	| 'totalSize'
	| 'workerSize'

/** A count, or a size with its unit, like "25 MiB". */
export type LimitValue = number | string

export type Limit = {
	/**
	 * Whether the limit is only a recommendation, or doesn't apply to every way
	 * of deploying. Going over is a warning instead of a failure.
	 */
	advisory?: boolean
	/** Highest value the provider accepts, for all tiers or for each one. */
	max: LimitValue | Partial<Record<TierName, LimitValue>>
	/**
	 * Anything the documentation leaves out or gets wrong. Reports show it to
	 * people whose build is close to or over the limit.
	 */
	note?: string
	/** Documentation that states the limit. */
	source: string
}

export type Provider = {
	/** Whether folders count as files. */
	countsFolders?: boolean
	/** Files the provider doesn't count, in `.gitignore` syntax. */
	ignore?: string[]
	/** File in the build folder that lists more files to ignore. */
	ignoreFile?: string
	limits: Partial<Record<LimitName, Limit>>
	name: string
	/** Name of each plan, as the provider writes it. */
	tiers: Partial<Record<TierName, string>>
}

/** Every known provider with its tiers, limits, and documentation links. */
export const providers: Record<ProviderName, Provider> = data

export type ResolvedLimit = {
	isAdvisory: boolean
	/** Whether the provider's sizes are powers of 1024 instead of 1000. */
	isBinary: boolean
	isSize: boolean
	/** Bytes for sizes, a plain number otherwise. */
	max: number
	name: LimitName
	note: string | undefined
	source: string
}

/**
 * Get the limits that apply to one tier of a provider.
 *
 * @throws {Error} If the provider or tier isn't in the limits file
 */
export function getLimits(providerName: ProviderName, tier: TierName): ResolvedLimit[] {
	// Names often come from the command line or JavaScript, so don't rely on the types
	if (!Object.hasOwn(providers, providerName)) {
		throw new Error(
			`Unknown provider "${providerName}". Use one of: ${Object.keys(providers).join(', ')}.`,
		)
	}

	const provider = providers[providerName]
	if (!Object.hasOwn(provider.tiers, tier)) {
		throw new Error(
			`${provider.name} has no "${tier}" tier. Use one of: ${Object.keys(provider.tiers).join(', ')}.`,
		)
	}

	const limits: ResolvedLimit[] = []
	for (const [name, { advisory = false, max, note, source }] of Object.entries(provider.limits)) {
		const value = typeof max === 'object' ? max[tier] : max
		if (value !== undefined) {
			limits.push({
				isAdvisory: advisory,
				isBinary: typeof value === 'string' && value.endsWith('iB'),
				isSize: typeof value === 'string',
				max: typeof value === 'string' ? parseSize(value) : value,
				name: name as LimitName,
				note,
				source,
			})
		}
	}

	return limits
}
