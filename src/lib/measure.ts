import { readFile, stat } from 'node:fs/promises'
import path from 'node:path'
import type { LimitName, Provider } from './providers'
import type { RuleLine } from './rules'
import type { ScannedFile } from './scan'
import { parseHeaders, parseRedirects } from './rules'
import { scanFolder } from './scan'

/** A file, folder, or line in a file that takes up part of a limit. */
export type Usage = {
	/** Line number, for limits on the contents of a file. */
	line?: number
	/** Path relative to the build folder, or to the Worker for its code. */
	path: string
	/** Bytes for sizes, a plain number otherwise. */
	value: number
}

type Measurement = {
	/** The highest value found, or the total for limits on the whole build. */
	actual: number
	/** Find what to look at. Only called when needed, to keep passing checks fast. */
	findUsage: (max: number, isNotable: (value: number) => boolean) => Usage[]
}

export type Measurements = Partial<Record<LimitName, Measurement>>

const maxContributors = 10

function sortUsage(usage: Usage[]): Usage[] {
	return usage.toSorted((a, b) =>
		a.value === b.value ? a.path.localeCompare(b.path) : b.value - a.value,
	)
}

/** Measure a limit that applies to each file or line on its own. */
function measureEach(usage: Usage[]): Measurement {
	let actual = 0
	for (const { value } of usage) {
		actual = Math.max(actual, value)
	}

	return {
		actual,
		findUsage: (_max, isNotable) => sortUsage(usage.filter(({ value }) => isNotable(value))),
	}
}

/** Measure a limit that applies to everything together. */
function measureTotal(usage: Usage[]): Measurement {
	let actual = 0
	for (const { value } of usage) {
		actual += value
	}

	return { actual, findUsage: () => sortUsage(usage).slice(0, maxContributors) }
}

/** Measure the number of rules in a file, and find the first one over the limit. */
function measureRules(file: string, rules: RuleLine[]): Measurement {
	return {
		actual: rules.length,
		findUsage: (max) =>
			rules.slice(max, max + 1).map(({ line }) => ({ line, path: file, value: max + 1 })),
	}
}

function measureLines(file: string, lines: RuleLine[]): Measurement {
	return measureEach(lines.map(({ length, line }) => ({ line, path: file, value: length })))
}

function measureSizes(files: ScannedFile[]): Usage[] {
	return files.map((file) => ({ path: file.path, value: file.size }))
}

function countByFolder(files: ScannedFile[]): Usage[] {
	const counts = new Map<string, number>()
	for (const file of files) {
		const folder = path.posix.dirname(file.path)
		counts.set(folder, (counts.get(folder) ?? 0) + 1)
	}

	return Array.from(counts, ([folder, value]) => ({ path: folder, value }))
}

async function readIfExists(file: string): Promise<string | undefined> {
	try {
		return await readFile(file, 'utf8')
	} catch (error) {
		if (error instanceof Error && 'code' in error && error.code === 'ENOENT') {
			return undefined
		}

		throw error
	}
}

/** Measure a folder of files the way a provider counts them. */
export async function measureFolder(
	folder: string,
	{ ignore = [], ignoreFile }: Provider,
): Promise<Measurements> {
	const [headers, redirects, ignoreList] = await Promise.all([
		readIfExists(path.join(folder, '_headers')),
		readIfExists(path.join(folder, '_redirects')),
		ignoreFile === undefined ? undefined : readIfExists(path.join(folder, ignoreFile)),
	])
	const files = await scanFolder(folder, [...ignore, ...(ignoreList?.split('\n') ?? [])])
	const folderCounts = countByFolder(files)
	const sizes = measureSizes(files)
	const measurements: Measurements = {
		fileCount: measureTotal(folderCounts),
		fileSize: measureEach(sizes),
		folderFileCount: measureEach(folderCounts),
		totalSize: measureTotal(sizes),
	}

	if (headers !== undefined) {
		const { lines, rules } = parseHeaders(headers)
		measurements.headerLength = measureLines('_headers', lines)
		measurements.headerRules = measureRules('_headers', rules)
	}

	if (redirects !== undefined) {
		const { dynamicRules, lines, staticRules } = parseRedirects(redirects)
		measurements.dynamicRedirects = measureRules('_redirects', dynamicRules)
		measurements.redirectLength = measureLines('_redirects', lines)
		measurements.redirectRules = measureRules('_redirects', lines)
		measurements.staticRedirects = measureRules('_redirects', staticRules)
	}

	return measurements
}

/**
 * Measure the code of a Worker, which is either one file or a folder of
 * modules.
 */
export async function measureWorker(worker: string): Promise<Measurements> {
	const stats = await stat(worker)
	const files = stats.isDirectory()
		? // Source maps are uploaded, but don't count
			await scanFolder(worker, ['*.map'])
		: [{ path: path.basename(worker), size: stats.size }]

	return { workerSize: measureTotal(measureSizes(files)) }
}
