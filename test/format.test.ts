import path from 'node:path'
import { stripVTControlCharacters } from 'node:util'
import { describe, expect, it, vi } from 'vitest'
import type { Check, Report } from '../src/lib'
import { formatReport, formatSummary } from '../src/lib'

vi.mock('../src/lib/limits.json', () => ({
	default: {
		'cloudflare-workers': {
			limits: {
				fileCount: { max: 20_000, source: 'https://example.com/files' },
				fileSize: { max: '25 MiB', source: 'https://example.com/files' },
				headerRules: { max: 100, source: 'https://example.com/headers' },
				workerSize: { max: '64 MiB', source: 'https://example.com/worker' },
			},
			name: 'Cloudflare Workers',
			tiers: { free: 'Free' },
		},
		'gitlab-pages': {
			countsFolders: true,
			limits: { fileCount: { max: 200_000, source: 'https://example.com/files' } },
			name: 'GitLab Pages',
			tiers: { free: 'Free' },
		},
		netlify: {
			limits: { fileSize: { max: '100 MB', source: 'https://example.com/size' } },
			name: 'Netlify',
			tiers: { free: 'Free' },
		},
	},
}))

const mebibyte = 1024 ** 2

const files: Check = {
	actual: 1234,
	limit: 'fileCount',
	max: 20_000,
	source: 'https://example.com/files',
	status: 'pass',
	usage: [],
}

const report: Report = {
	checks: [files],
	fileCount: 1234,
	folder: path.resolve('dist'),
	ok: true,
	provider: 'cloudflare-workers',
	tier: 'free',
	totalSize: 3 * mebibyte,
	worker: undefined,
}

function format(overrides: Partial<Report> = {}): string[] {
	return stripVTControlCharacters(formatReport({ ...report, ...overrides })).split('\n')
}

describe('formatReport', () => {
	it('should summarize a build within all limits', () => {
		expect(format()).toEqual([
			'Cloudflare Workers (Free)',
			'1,234 files, 3 MiB in dist',
			'',
			'✓ Files  1,234 of 20,000 (6%)',
			'',
			'Within all limits.',
		])
	})

	it('should list files over and close to a limit', () => {
		const fileSize: Check = {
			actual: 30 * mebibyte,
			limit: 'fileSize',
			max: 25 * mebibyte,
			source: 'https://example.com/files',
			status: 'fail',
			usage: [
				{ path: 'video.mp4', value: 30 * mebibyte },
				{ path: 'nested/audio.wav', value: 22.5 * mebibyte },
			],
		}
		expect(format({ checks: [files, fileSize], ok: false }).slice(3)).toEqual([
			'✓ Files         1,234 of 20,000 (6%)',
			'✗ Largest file  30 MiB of 25 MiB (120%)',
			'      30 MiB  video.mp4',
			'    22.5 MiB  nested/audio.wav',
			'',
			'Over 1 limit.',
			'See https://example.com/files',
		])
	})

	it('should show the difference if rounding hides it', () => {
		const fileSize: Check = {
			actual: 25 * mebibyte + 100,
			limit: 'fileSize',
			max: 25 * mebibyte,
			source: 'https://example.com/files',
			status: 'fail',
			usage: [],
		}
		expect(format({ checks: [fileSize], ok: false })).toContain(
			'✗ Largest file  25 MiB of 25 MiB (100 B over)',
		)
	})

	it('should say how many files it leaves out', () => {
		const usage = Array.from({ length: 1012 }, (_, i) => ({
			path: `${i}.bin`,
			value: 26 * mebibyte,
		}))
		const fileSize: Check = {
			actual: 26 * mebibyte,
			limit: 'fileSize',
			max: 25 * mebibyte,
			source: 'https://example.com/files',
			status: 'fail',
			usage,
		}
		const lines = format({ checks: [fileSize], ok: false })
		expect(lines.filter((line) => line.includes('.bin'))).toHaveLength(10)
		expect(lines).toContain('    and 1,002 more')
	})

	it('should point at the line of the first rule over a limit', () => {
		const headerRules: Check = {
			actual: 120,
			limit: 'headerRules',
			max: 100,
			source: 'https://example.com/headers',
			status: 'fail',
			usage: [{ line: 201, path: '_headers', value: 101 }],
		}
		expect(format({ checks: [headerRules], ok: false })).toContain(
			'    First rule over the limit: _headers:201',
		)
	})

	it('should explain a limit with its note, but only for problems', () => {
		const note = 'Folders count too.'
		const usage = [{ path: 'images', value: 19_000 }]
		const warning: Check = { ...files, actual: 19_000, note, status: 'warn', usage }
		expect(format({ checks: [warning] }).slice(3, 7)).toEqual([
			'! Files  19,000 of 20,000 (95%)',
			'    19,000  images',
			'    Note: Folders count too.',
			'',
		])
		expect(format({ checks: [{ ...files, note }] }).join('\n')).not.toContain('Note')
	})

	it('should only link to each source once, and only for problems', () => {
		const warning: Check = { ...files, actual: 19_000, status: 'warn' }
		const lines = format({
			checks: [
				warning,
				{ ...warning, limit: 'fileSize' },
				{ ...files, limit: 'headerRules', source: 'https://example.com/headers' },
			],
		})
		expect(lines.slice(-2)).toEqual(['2 warnings.', 'See https://example.com/files'])
	})

	it('should explain why warnings fail in strict mode', () => {
		const lines = format({ checks: [{ ...files, actual: 19_000, status: 'warn' }], ok: false })
		expect(lines).toContain('1 warning. Strict mode counts them as failures.')
	})

	it('should use the units of the provider', () => {
		const fileSize: Check = {
			...files,
			actual: 1_500_000,
			limit: 'fileSize',
			max: 100_000_000,
		}
		const lines = format({
			checks: [fileSize],
			fileCount: 1,
			provider: 'netlify',
			totalSize: 1_500_000,
		})
		expect(lines).toContain('1 file, 1.5 MB in dist')
		expect(lines).toContain('✓ Largest file  1.5 MB of 100 MB (1%)')
	})

	it('should say if folders count as files', () => {
		expect(format({ checks: [{ ...files, max: 200_000 }], provider: 'gitlab-pages' })).toContain(
			'✓ Files and folders  1,234 of 200,000 (0%)',
		)
	})

	it('should show folders and Workers outside the working directory in full', () => {
		const folder = path.resolve('..', 'elsewhere')
		expect(format({ folder })[1]).toBe(`1,234 files, 3 MiB in ${folder}`)
		expect(format({ folder: process.cwd() })[1]).toBe('1,234 files, 3 MiB in .')
		expect(format({ folder: undefined, worker: path.resolve('out') })[1]).toBe('Worker in out')
	})
})

describe('formatSummary', () => {
	const workerSize: Check = { ...files, actual: 1.5 * mebibyte, limit: 'workerSize' }

	it('should describe the build in one line', () => {
		expect(formatSummary(report)).toBe(
			'Within all limits for Cloudflare Workers (Free): 1,234 files, 3 MiB in dist',
		)
		const worker = path.resolve('out')
		expect(formatSummary({ ...report, checks: [files, workerSize], worker })).toBe(
			'Within all limits for Cloudflare Workers (Free): 1,234 files, 3 MiB in dist, 1.5 MiB Worker',
		)
		expect(formatSummary({ ...report, checks: [workerSize], folder: undefined, worker })).toBe(
			'Within all limits for Cloudflare Workers (Free): 1.5 MiB Worker in out',
		)
	})

	it('should count limits that are a problem', () => {
		const failed: Check = { ...files, status: 'fail' }
		const warned: Check = { ...files, status: 'warn' }
		expect(formatSummary({ ...report, checks: [failed, warned, failed], ok: false })).toContain(
			'Over 2 limits for ',
		)
		expect(formatSummary({ ...report, checks: [files, warned] })).toContain('1 warning for ')
	})
})
