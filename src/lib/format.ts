import path from 'node:path'
import { styleText } from 'node:util'
import type { Check, Report, Status } from './check'
import type { Usage } from './measure'
import type { LimitName, ResolvedLimit } from './providers'
import { getLimits, providers } from './providers'
import { formatSize } from './size'

const limitLabels: Record<LimitName, string> = {
	dynamicRedirects: 'Dynamic redirects',
	fileCount: 'Files',
	fileSize: 'Largest file',
	folderFileCount: 'Files in a folder',
	headerLength: 'Longest header',
	headerRules: 'Header rules',
	redirectLength: 'Longest redirect',
	redirectRules: 'Redirects',
	sourceMapSize: 'Source maps',
	staticRedirects: 'Static redirects',
	totalSize: 'Total size',
	workerSize: 'Worker size',
}

const statusStyles = {
	fail: { color: 'red', symbol: '✗' },
	pass: { color: 'green', symbol: '✓' },
	warn: { color: 'yellow', symbol: '!' },
} as const satisfies Record<Status, { color: string; symbol: string }>

const ruleCountLimits: ReadonlySet<LimitName> = new Set([
	'dynamicRedirects',
	'headerRules',
	'redirectRules',
	'staticRedirects',
])

const maxUsageLines = 10

const formatCount = (count: number): string => count.toLocaleString('en-US')

const pluralize = (count: number, noun: string): string =>
	`${formatCount(count)} ${count === 1 ? noun : `${noun}s`}`

const formatLocation = ({ line, path: usagePath }: Usage): string =>
	line === undefined ? usagePath : `${usagePath}:${line}`

function formatUsage({ limit, max, usage }: Check, format: (value: number) => string): string[] {
	if (ruleCountLimits.has(limit)) {
		return usage.map((entry) => `    First rule over the limit: ${formatLocation(entry)}`)
	}

	const visible = usage.slice(0, maxUsageLines)
	const width = Math.max(0, ...visible.map(({ value }) => format(value).length))
	const lines = visible.map((entry) => {
		const amount = format(entry.value).padStart(width)
		return `    ${entry.value > max ? styleText('red', amount) : amount}  ${formatLocation(entry)}`
	})

	return usage.length > visible.length
		? [...lines, `    and ${formatCount(usage.length - visible.length)} more`]
		: lines
}

function formatCheck(check: Check, limit: ResolvedLimit | undefined, label: string): string[] {
	const { color, symbol } = statusStyles[check.status]
	const format = (value: number): string =>
		limit?.isSize ? formatSize(value, limit.isBinary) : formatCount(value)
	const actual = format(check.actual)
	const max = format(check.max)
	// Rounding can hide a small difference, so spell it out
	const comparison =
		actual === max && check.actual > check.max
			? `${format(check.actual - check.max)} over`
			: `${Math.floor((check.actual / check.max) * 100)}%`
	const summary = `${actual} of ${max} (${comparison})`

	return [
		`${styleText(color, symbol)} ${label}  ${check.status === 'pass' ? summary : styleText(color, summary)}`,
		...formatUsage(check, format),
		...(check.status === 'pass' || check.note === undefined ? [] : [`    Note: ${check.note}`]),
	]
}

function formatPath(target: string): string {
	const relativePath = path.relative('', target)
	if (relativePath === '') {
		return '.'
	}

	return relativePath.startsWith('..') ? target : relativePath
}

function formatPlatform({ provider, tier }: Report): string {
	const { name, tiers } = providers[provider]
	return `${name} (${tiers[tier] ?? tier})`
}

/** Whether the provider's sizes are powers of 1024, if it has any. */
function getIsBinary({ provider, tier }: Report): boolean | undefined {
	return getLimits(provider, tier).find(({ isSize }) => isSize)?.isBinary
}

function formatFolder(report: Report, folder: string): string {
	const size = formatSize(report.totalSize, getIsBinary(report))
	return `${pluralize(report.fileCount, 'file')}, ${size} in ${formatPath(folder)}`
}

function formatVerdict({ checks, ok }: Report): string {
	const failures = checks.filter(({ status }) => status === 'fail').length
	if (failures > 0) {
		return styleText('red', `Over ${pluralize(failures, 'limit')}.`)
	}

	const warnings = checks.filter(({ status }) => status === 'warn').length
	if (warnings > 0) {
		const summary = `${pluralize(warnings, 'warning')}.`
		return ok
			? styleText('yellow', summary)
			: styleText('red', `${summary} Strict mode counts them as failures.`)
	}

	return styleText('green', 'Within all limits.')
}

/**
 * Format a report as a single line without colors, for logs. It doesn't say
 * which files are the problem.
 */
export function formatSummary(report: Report): string {
	const { checks, folder, worker } = report
	const count = (status: Status): number => checks.filter((check) => check.status === status).length
	const failures = count('fail')
	const warnings = count('warn')
	const verdict =
		failures > 0
			? `Over ${pluralize(failures, 'limit')}`
			: warnings > 0
				? pluralize(warnings, 'warning')
				: 'Within all limits'

	const contents: string[] = []
	if (folder !== undefined) {
		contents.push(formatFolder(report, folder))
	}

	if (worker !== undefined) {
		const size = checks.find(({ limit }) => limit === 'workerSize')?.actual ?? 0
		const location = folder === undefined ? ` in ${formatPath(worker)}` : ''
		contents.push(`${formatSize(size, getIsBinary(report))} Worker${location}`)
	}

	return `${verdict} for ${formatPlatform(report)}: ${contents.join(', ')}`
}

/**
 * Format a report as text for people to read. Colors are left out if the
 * terminal doesn't support them.
 */
export function formatReport(report: Report): string {
	const { countsFolders } = providers[report.provider]
	const labels = countsFolders ? { ...limitLabels, fileCount: 'Files and folders' } : limitLabels
	const limits = new Map(
		getLimits(report.provider, report.tier).map((limit) => [limit.name, limit]),
	)
	const labelWidth = Math.max(...report.checks.map(({ limit }) => labels[limit].length))
	const sources = new Set(
		report.checks.filter(({ status }) => status !== 'pass').map(({ source }) => source),
	)

	return [
		styleText('bold', formatPlatform(report)),
		...(report.folder === undefined ? [] : [formatFolder(report, report.folder)]),
		...(report.worker === undefined ? [] : [`Worker in ${formatPath(report.worker)}`]),
		'',
		...report.checks.flatMap((check) =>
			formatCheck(check, limits.get(check.limit), labels[check.limit].padEnd(labelWidth)),
		),
		'',
		formatVerdict(report),
		...Array.from(sources, (source) => `See ${source}`),
	].join('\n')
}
