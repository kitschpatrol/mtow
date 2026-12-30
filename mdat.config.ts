import { mdatConfig } from '@kitschpatrol/mdat-config'
import cliHelpPlugin from 'mdat-plugin-cli-help'
import type { Limit, LimitName, Provider, TierName } from './src/lib/providers'
import limits from './src/lib/limits.json' with { type: 'json' }

const providers: Array<[string, Provider]> = Object.entries(limits)

const otherLimits: Partial<Record<LimitName, string>> = {
	dynamicRedirects: 'dynamic redirects',
	folderFileCount: 'files per folder',
	headerLength: 'characters per header',
	headerRules: 'header rules',
	redirectLength: 'characters per redirect',
	redirectRules: 'redirects',
	sourceMapSize: 'of source maps',
	staticRedirects: 'static redirects',
	workerSize: 'of Worker code',
}

function formatLimit(limit: Limit | undefined, tier: TierName, unit = ''): string | undefined {
	const value = typeof limit?.max === 'object' ? limit.max[tier] : limit?.max
	if (limit === undefined || value === undefined) {
		return undefined
	}

	const text = [value.toLocaleString('en-US'), unit].filter((part) => part !== '').join(' ')
	return `[${text}](${limit.source})${limit.advisory ? '\\*' : ''}`
}

function formatTier(provider: Provider, tier: TierName): string {
	const { fileCount, fileSize, totalSize } = provider.limits
	const others = Object.entries(otherLimits).map(([name, unit]) =>
		formatLimit(provider.limits[name as LimitName], tier, unit),
	)

	return [
		formatLimit(fileCount, tier) ?? '',
		formatLimit(fileSize, tier) ?? '',
		formatLimit(totalSize, tier) ?? '',
		others.filter((other) => other !== undefined).join('<br>'),
	].join(' | ')
}

/** Make a table row for each group of tiers with the same limits. */
function formatProvider([id, provider]: [string, Provider]): string[] {
	const tiers = Object.groupBy(Object.keys(provider.tiers) as TierName[], (tier) =>
		formatTier(provider, tier),
	)

	return Object.entries(tiers).map(
		([cells, names = []]) =>
			`| ${provider.name}<br>\`${id}\` | ${names.map((name) => `\`${name}\``).join('<br>')} | ${cells} |`,
	)
}

export default mdatConfig({
	...cliHelpPlugin,
	limits: () =>
		[
			'| Provider | Tiers | Files | File size | Total size | Other limits |',
			'| --- | --- | --- | --- | --- | --- |',
			...providers.flatMap((entry) => formatProvider(entry)),
		].join('\n'),
	platforms: () =>
		providers
			.map(([, { name, tiers }]) => `- ${name}  \n  _${Object.values(tiers).join(', ')}_`)
			.join('\n'),
})
