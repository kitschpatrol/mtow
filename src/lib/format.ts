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
	]
}

function formatPath(target: string): string {
	const relativePath = path.relative('', target)
	if (relativePath === '') {
		return '.'
	}

	return relativePath.startsWith('..') ? target : relativePath
}

function formatSummary({ checks, ok }: Report): string {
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
 * Format a report as text for people to read. Colors are left out if the
 * terminal doesn't support them.
 */
export function formatReport(report: Report): string {
	const { countsFolders, name, tiers } = providers[report.provider]
	const labels = countsFolders ? { ...limitLabels, fileCount: 'Files and folders' } : limitLabels
	const limits = new Map(
		getLimits(report.provider, report.tier).map((limit) => [limit.name, limit]),
	)
	const isBinary = limits.values().find(({ isSize }) => isSize)?.isBinary
	const labelWidth = Math.max(...report.checks.map(({ limit }) => labels[limit].length))
	const sources = new Set(
		report.checks.filter(({ status }) => status !== 'pass').map(({ source }) => source),
	)

	return [
		styleText('bold', `${name} (${tiers[report.tier] ?? report.tier})`),
		...(report.folder === undefined
			? []
			: [
					`${pluralize(report.fileCount, 'file')}, ${formatSize(report.totalSize, isBinary)} in ${formatPath(report.folder)}`,
				]),
		...(report.worker === undefined ? [] : [`Worker in ${formatPath(report.worker)}`]),
		'',
		...report.checks.flatMap((check) =>
			formatCheck(check, limits.get(check.limit), labels[check.limit].padEnd(labelWidth)),
		),
		'',
		formatSummary(report),
		...Array.from(sources, (source) => `See ${source}`),
	].join('\n')
}
