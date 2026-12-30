import { readFile, stat } from 'node:fs/promises'
import path from 'node:path'
import type { IsModule } from './build'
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

/**
 * Measure the number of files, and find the folders that have the most of them.
 * Folders include their subfolders, since a site often has a folder per page.
 */
function measureFileCount(folderCounts: Usage[]): Measurement {
	const { actual } = measureTotal(folderCounts)

	return {
		actual,
		findUsage() {
			const totals = new Map<string, number>()
			for (const { path: folder, value } of folderCounts) {
				for (let parent = folder; parent !== '.'; parent = path.posix.dirname(parent)) {
					totals.set(parent, (totals.get(parent) ?? 0) + value)
				}
			}

			// Leave out folders with less than 1% of the files
			const usage = Array.from(totals, ([folder, value]) => ({ path: folder, value })).filter(
				({ value }) => value * 100 >= actual,
			)
			return usage.length === 0
				? [{ path: '.', value: actual }]
				: sortUsage(usage).slice(0, maxContributors)
		},
	}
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

/** Count what's directly in each folder, optionally with its subfolders. */
function countByFolder(files: ScannedFile[], countsFolders: boolean): Usage[] {
	const counts = new Map<string, number>()
	const count = (entry: string): void => {
		const folder = path.posix.dirname(entry)
		const isNewFolder = !counts.has(folder)
		counts.set(folder, (counts.get(folder) ?? 0) + 1)

		if (countsFolders && isNewFolder && folder !== '.') {
			count(folder)
		}
	}

	for (const file of files) {
		count(file.path)
	}

	return Array.from(counts, ([folder, value]) => ({ path: folder, value }))
}

async function readIfExists(file: string): Promise<string | undefined> {
	try {
		return await readFile(file, 'utf8')
	} catch (error) {
		// A folder with the name of a configuration file has no special meaning
		if (
			error instanceof Error &&
			'code' in error &&
			(error.code === 'ENOENT' || error.code === 'EISDIR')
		) {
			return undefined
		}

		throw error
	}
}

/** Measure a folder of files the way a provider counts them. */
export async function measureFolder(
	folder: string,
	{ countsFolders = false, ignore = [], ignoreFile }: Provider,
): Promise<{ fileCount: number; measurements: Measurements }> {
	const [headers, redirects, ignoreList] = await Promise.all([
		readIfExists(path.join(folder, '_headers')),
		readIfExists(path.join(folder, '_redirects')),
		ignoreFile === undefined ? undefined : readIfExists(path.join(folder, ignoreFile)),
	])
	const files = await scanFolder(folder, [...ignore, ...(ignoreList?.split('\n') ?? [])])
	const folderCounts = countByFolder(files, countsFolders)
	const sizes = measureSizes(files)
	const measurements: Measurements = {
		fileCount: measureFileCount(folderCounts),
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

	return { fileCount: files.length, measurements }
}

/**
 * Measure the code of a Worker, which is either one file or a folder of
 * modules.
 *
 * @param worker - Absolute path of the file or folder
 * @param isModule - Leaves out files in the folder that don't get uploaded
 */
export async function measureWorker(
	worker: string,
	isModule: IsModule = () => true,
): Promise<Measurements> {
	const stats = await stat(worker)
	if (!stats.isDirectory()) {
		return { workerSize: measureTotal([{ path: path.basename(worker), value: stats.size }]) }
	}

	// Source maps have a limit of their own
	const scannedFiles = await scanFolder(worker)
	const files = measureSizes(scannedFiles.filter((file) => isModule(file.path)))
	const { code = [], sourceMaps } = Object.groupBy(files, (file) =>
		file.path.endsWith('.map') ? 'sourceMaps' : 'code',
	)

	return {
		workerSize: measureTotal(code),
		...(sourceMaps !== undefined && { sourceMapSize: measureTotal(sourceMaps) }),
	}
}
