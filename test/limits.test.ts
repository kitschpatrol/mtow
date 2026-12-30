import { describe, expect, it } from 'vitest'
import type { Limit, Provider } from '../src/lib'
import { providers } from '../src/lib'
import { parseSize } from '../src/lib/size'

const providerEntries: Array<[string, Provider]> = Object.entries(providers)
const limitEntries: Array<[string, string, Limit, Provider]> = providerEntries.flatMap(
	([name, provider]) =>
		Object.entries(provider.limits).map(([limitName, limit]): [string, string, Limit, Provider] => [
			name,
			limitName,
			limit,
			provider,
		]),
)

const sizeLimits = new Set(['fileSize', 'sourceMapSize', 'totalSize', 'workerSize'])
const countLimits = new Set([
	'dynamicRedirects',
	'fileCount',
	'folderFileCount',
	'headerLength',
	'headerRules',
	'redirectLength',
	'redirectRules',
	'staticRedirects',
])
const providerKeys = ['countsFolders', 'ignore', 'ignoreFile', 'limits', 'name', 'tiers']
const limitKeys = ['advisory', 'max', 'note', 'source']

function getValues({ max }: Limit): Array<number | string> {
	return typeof max === 'object' ? Object.values(max) : [max]
}

describe('limits file', () => {
	it.each(providerEntries)('should have a free tier and limits for %s', (_name, provider) => {
		expect(Object.keys(provider.tiers)[0]).toBe('free')
		expect(Object.keys(provider.limits)).not.toHaveLength(0)
	})

	// TypeScript doesn't report unknown keys in an imported JSON file
	it.each(providerEntries)('should only use known keys for %s', (_name, provider) => {
		expect(providerKeys).toEqual(expect.arrayContaining(Object.keys(provider)))
		for (const limit of Object.values(provider.limits)) {
			expect(limitKeys).toEqual(expect.arrayContaining(Object.keys(limit)))
		}
	})

	it.each(limitEntries)(
		'should only use known tiers for %s %s',
		(_name, _limit, limit, provider) => {
			const tiers = typeof limit.max === 'object' ? Object.keys(limit.max) : []
			expect(Object.keys(provider.tiers)).toEqual(expect.arrayContaining(tiers))
		},
	)

	it.each(limitEntries)('should have a valid value for %s %s', (_name, limitName, limit) => {
		expect(sizeLimits.has(limitName) || countLimits.has(limitName)).toBe(true)
		for (const value of getValues(limit)) {
			const amount = sizeLimits.has(limitName) ? parseSize(String(value)) : value
			expect(amount).toSatisfy((number) => Number.isSafeInteger(number) && Number(number) > 0)
		}
	})

	it.each(limitEntries)(
		'should link to documentation for %s %s',
		(_name, _limitName, { source }) => {
			expect(new URL(source).protocol).toBe('https:')
		},
	)
})
