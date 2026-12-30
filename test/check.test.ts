/* eslint-disable ts/naming-convention -- Keys are file names */

import { mkdir } from 'node:fs/promises'
import path from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Check, LimitName, Report } from '../src/lib'
import { checkLimits, setLogger, validateOptions } from '../src/lib'
import { createFiles, createFolder } from './helpers'

// Small limits keep these tests fast, and independent of changes to the real ones
vi.mock('../src/lib/limits.json', () => ({
	default: {
		'cloudflare-pages': {
			limits: { fileSize: { max: '1 KB', source: 'https://example.com/pages' } },
			name: 'Cloudflare Pages',
			tiers: { free: 'Free' },
		},
		'cloudflare-workers': {
			ignore: ['/.assetsignore', '/_headers', '/_redirects'],
			ignoreFile: '.assetsignore',
			limits: {
				dynamicRedirects: { max: 2, source: 'https://example.com/redirects' },
				fileCount: { max: { free: 10, paid: 20 }, source: 'https://example.com/files' },
				fileSize: { max: '1 KiB', source: 'https://example.com/files' },
				headerLength: { max: 20, source: 'https://example.com/headers' },
				headerRules: { max: 2, source: 'https://example.com/headers' },
				redirectLength: { max: 20, source: 'https://example.com/redirects' },
				sourceMapSize: {
					advisory: true,
					max: '1 KiB',
					note: 'Only applies to uploaded source maps.',
					source: 'https://example.com/maps',
				},
				staticRedirects: { max: 2, source: 'https://example.com/redirects' },
				workerSize: { max: '2 KiB', source: 'https://example.com/worker' },
			},
			name: 'Cloudflare Workers',
			tiers: { free: 'Free', paid: 'Paid' },
		},
		'gitlab-pages': {
			limits: { redirectRules: { max: 3, source: 'https://example.com/redirects' } },
			name: 'GitLab Pages',
			tiers: { free: 'Free' },
		},
		neocities: {
			countsFolders: true,
			limits: {
				fileCount: { max: 5, source: 'https://example.com/files' },
				folderFileCount: { max: 2, source: 'https://example.com/folder' },
			},
			name: 'Neocities',
			tiers: { free: 'Free' },
		},
		netlify: {
			limits: {
				fileSize: { advisory: true, max: '1 KB', source: 'https://example.com/size' },
				folderFileCount: { max: 3, source: 'https://example.com/folder' },
				totalSize: { max: { free: '2 KB' }, source: 'https://example.com/total' },
			},
			name: 'Netlify',
			tiers: { free: 'Free', pro: 'Pro' },
		},
		vercel: {
			limits: { fileSize: { advisory: true, max: '1 KB', source: 'https://example.com/size' } },
			name: 'Vercel',
			tiers: { free: 'Hobby' },
		},
	},
}))

const workerFolder = '.cloudflare/output/v1/workers/default'
const workerConfig = JSON.stringify({
	manifest: { mainModule: 'index.js', modules: {}, type: 'partial' },
})

function getCheck(report: Report, limit: LimitName): Check {
	const check = report.checks.find((candidate) => candidate.limit === limit)
	if (check === undefined) {
		throw new Error(`No check for ${limit}`)
	}

	return check
}

function useWorkingDirectory(folder: string): void {
	vi.spyOn(process, 'cwd').mockReturnValue(folder)
}

afterEach(() => {
	vi.restoreAllMocks()
	setLogger()
})

describe('limits on each file', () => {
	it('should pass a build within every limit', async () => {
		const folder = await createFolder({ 'index.html': 10, 'styles/main.css': 20 })
		const report = await checkLimits({ folder })
		expect(report).toMatchObject({
			fileCount: 2,
			folder,
			ok: true,
			provider: 'cloudflare-workers',
			tier: 'free',
			totalSize: 30,
			worker: undefined,
		})
		expect(report.checks.map(({ limit, status }) => [limit, status])).toEqual([
			['fileCount', 'pass'],
			['fileSize', 'pass'],
		])
	})

	it('should list every file over or close to the limit, largest first', async () => {
		const folder = await createFolder({
			'a.bin': 1025,
			'b.bin': 100,
			'nested/c.bin': 2000,
			'nested/d.bin': 900,
		})
		const report = await checkLimits({ folder })
		expect(report.ok).toBe(false)
		expect(getCheck(report, 'fileSize')).toEqual({
			actual: 2000,
			limit: 'fileSize',
			max: 1024,
			source: 'https://example.com/files',
			status: 'fail',
			usage: [
				{ path: 'nested/c.bin', value: 2000 },
				{ path: 'a.bin', value: 1025 },
				{ path: 'nested/d.bin', value: 900 },
			],
		})
	})

	it('should accept a file of exactly the maximum size', async () => {
		const folder = await createFolder({ 'a.bin': 1024 })
		const report = await checkLimits({ folder, warn: false })
		expect(getCheck(report, 'fileSize').status).toBe('pass')
	})
})

describe('limits on the whole build', () => {
	it('should list the folders with the most files', async () => {
		const folder = await createFolder({
			...createFiles(8, 'icons/'),
			...createFiles(3, 'pages/'),
		})
		const report = await checkLimits({ folder })
		expect(getCheck(report, 'fileCount')).toMatchObject({
			actual: 11,
			status: 'fail',
			usage: [
				{ path: 'icons', value: 8 },
				{ path: 'pages', value: 3 },
			],
		})
	})

	it('should count the files in subfolders when it lists folders', async () => {
		const pages = Object.fromEntries(
			Array.from({ length: 150 }, (_, i) => [`posts/${i}/index.html`, 1]),
		)
		const folder = await createFolder({ ...pages, 'drafts/a.html': 1, 'index.html': 1 })
		const report = await checkLimits({ folder })
		expect(getCheck(report, 'fileCount').usage).toEqual([{ path: 'posts', value: 150 }])
	})

	it('should list the build folder itself if there are no others', async () => {
		const report = await checkLimits({ folder: await createFolder(createFiles(11)) })
		expect(getCheck(report, 'fileCount').usage).toEqual([{ path: '.', value: 11 }])
	})

	it('should list no more than ten files for the total size', async () => {
		const files = Object.fromEntries(Array.from({ length: 12 }, (_, i) => [`${i}/a.bin`, 200 + i]))
		const report = await checkLimits({ folder: await createFolder(files), provider: 'netlify' })
		const check = getCheck(report, 'totalSize')
		expect(check).toMatchObject({ actual: 2466, status: 'fail' })
		expect(check.usage.map(({ value }) => value)).toEqual([
			211, 210, 209, 208, 207, 206, 205, 204, 203, 202,
		])
	})

	it('should count the files in each folder separately', async () => {
		const folder = await createFolder({
			...createFiles(3, 'a/'),
			...createFiles(4, 'a/b/'),
		})
		const report = await checkLimits({ folder, provider: 'netlify', warn: false })
		expect(getCheck(report, 'folderFileCount')).toMatchObject({
			actual: 4,
			status: 'fail',
			usage: [{ path: 'a/b', value: 4 }],
		})
	})
})

describe('folders that count as files', () => {
	it('should count each folder once, in the folder that contains it', async () => {
		const folder = await createFolder({
			...createFiles(2, 'posts/a/'),
			'index.html': 1,
			'posts/b/c/index.html': 1,
		})
		const report = await checkLimits({ folder, provider: 'neocities' })
		expect(report.fileCount).toBe(4)
		// Four files, and the folders posts, posts/a, posts/b, and posts/b/c
		expect(getCheck(report, 'fileCount')).toMatchObject({ actual: 8, status: 'fail' })
		expect(getCheck(report, 'folderFileCount')).toMatchObject({ actual: 2, status: 'warn' })
	})

	it('should only count files for other providers', async () => {
		const folder = await createFolder({ 'a/b/c/index.html': 1 })
		const report = await checkLimits({ folder })
		expect(getCheck(report, 'fileCount').actual).toBe(1)
	})
})

describe('ignored files', () => {
	it('should leave out files the provider does not count', async () => {
		const folder = await createFolder({
			'.assetsignore': '*.map\r\n/drafts',
			_headers: '/*\n  X-A: b',
			_redirects: '/a /b',
			'drafts/a.html': 5000,
			'index.html': 1,
			'main.js.map': 5000,
		})
		expect(await checkLimits({ folder })).toMatchObject({ fileCount: 1, ok: true, totalSize: 1 })
	})

	it('should only read an ignore file the provider supports', async () => {
		const folder = await createFolder({ '.assetsignore': '*.map', 'main.js.map': 1 })
		expect(await checkLimits({ folder, provider: 'netlify' })).toMatchObject({ fileCount: 2 })
	})
})

describe('rule files', () => {
	it('should point at the first rule over the limit', async () => {
		const folder = await createFolder({
			_headers: '/a\n  A: 1\n/b\n  B: 1\n/c\n  C: 1\n/d\n  D: 1',
			_redirects: '/a /b\n/c /d\n/e /f\n/x/* /y\n/z/* /y',
			'index.html': 1,
		})
		const report = await checkLimits({ folder, warn: false })
		expect(getCheck(report, 'headerRules')).toMatchObject({
			actual: 4,
			status: 'fail',
			usage: [{ line: 5, path: '_headers', value: 3 }],
		})
		expect(getCheck(report, 'staticRedirects')).toMatchObject({
			actual: 3,
			status: 'fail',
			usage: [{ line: 3, path: '_redirects', value: 3 }],
		})
		expect(getCheck(report, 'dynamicRedirects')).toMatchObject({ actual: 2, status: 'pass' })
	})

	it('should count static and dynamic redirects together', async () => {
		const folder = await createFolder({
			_redirects: '/a /b\n# Comment\n/x/* /y\n/c /d\n/e /f',
			'index.html': 1,
		})
		const report = await checkLimits({ folder, provider: 'gitlab-pages' })
		expect(getCheck(report, 'redirectRules')).toMatchObject({
			actual: 4,
			status: 'fail',
			usage: [{ line: 5, path: '_redirects', value: 4 }],
		})
	})

	it('should allow folders with the names of rule files', async () => {
		const folder = await createFolder({
			'.assetsignore/a.txt': 1,
			'_headers/index.html': 1,
			'_redirects/index.html': 1,
		})
		const report = await checkLimits({ folder, provider: 'cloudflare-pages' })
		expect(report).toMatchObject({ fileCount: 3, ok: true })
		await expect(checkLimits({ folder })).rejects.toThrow(`No files to deploy in ${folder}`)
	})

	it('should list lines that are too long', async () => {
		const folder = await createFolder({
			_headers: `/a\n  X-Long: ${'x'.repeat(20)}`,
			_redirects: `/a /b\n/${'y'.repeat(30)} /c`,
			'index.html': 1,
		})
		const report = await checkLimits({ folder })
		expect(getCheck(report, 'headerLength').usage).toEqual([
			{ line: 2, path: '_headers', value: 28 },
		])
		expect(getCheck(report, 'redirectLength').usage).toEqual([
			{ line: 2, path: '_redirects', value: 34 },
		])
	})
})

describe('warnings', () => {
	it.each([
		[undefined, 819, 'pass'],
		[undefined, 820, 'warn'],
		[50, 511, 'pass'],
		[50, 512, 'warn'],
		[100, 1023, 'pass'],
		[100, 1024, 'warn'],
		[false, 1024, 'pass'],
	] as const)(
		'with a threshold of %j should give %j bytes the status %j',
		async (warn, size, status) => {
			const folder = await createFolder({ 'a.bin': size })
			const report = await checkLimits({ folder, warn })
			expect(getCheck(report, 'fileSize').status).toBe(status)
			expect(report.ok).toBe(true)
		},
	)

	it('should fail on warnings if strict', async () => {
		const folder = await createFolder({ 'a.bin': 1000 })
		const report = await checkLimits({ folder, strict: true })
		expect(getCheck(report, 'fileSize').status).toBe('warn')
		expect(report.ok).toBe(false)
	})

	it('should only warn over an advisory limit', async () => {
		const folder = await createFolder({ 'a.bin': 1500 })
		const report = await checkLimits({ folder, provider: 'netlify' })
		expect(getCheck(report, 'fileSize')).toMatchObject({
			status: 'warn',
			usage: [{ path: 'a.bin', value: 1500 }],
		})
		expect(report.ok).toBe(true)
	})

	it('should skip advisory limits if warnings are off', async () => {
		const folder = await createFolder({ 'a.bin': 1500 })
		const report = await checkLimits({ folder, provider: 'netlify', strict: true, warn: false })
		expect(report.checks.map(({ limit }) => limit)).toEqual(['folderFileCount', 'totalSize'])
		expect(report.ok).toBe(true)
	})

	it('should refuse to check only advisory limits without warnings', async () => {
		const folder = await createFolder({ 'a.bin': 1500 })
		await expect(checkLimits({ folder, provider: 'vercel', warn: false })).rejects.toThrow(
			'Every limit for Vercel is only a warning',
		)
	})

	it.each([0, -1, 101, NaN])('should reject a threshold of %j', async (warn) => {
		await expect(checkLimits({ warn })).rejects.toThrow('Invalid warning threshold')
	})
})

describe('providers and tiers', () => {
	it('should apply the limits of the tier', async () => {
		const folder = await createFolder(createFiles(15))
		expect(await checkLimits({ folder })).toMatchObject({ ok: false })
		expect(await checkLimits({ folder, tier: 'paid' })).toMatchObject({ ok: true })
	})

	it('should skip limits the tier does not have', async () => {
		const folder = await createFolder({ 'a.bin': 1 })
		const report = await checkLimits({ folder, provider: 'netlify', tier: 'pro' })
		expect(report.checks.map(({ limit }) => limit)).toEqual(['fileSize', 'folderFileCount'])
	})

	it('should reject unknown names', async () => {
		const folder = await createFolder({ 'a.bin': 1 })
		// @ts-expect-error - Testing invalid input
		await expect(checkLimits({ folder, provider: 'toString' })).rejects.toThrow(
			'Unknown provider "toString". Use one of: cloudflare-pages, cloudflare-workers, gitlab-pages, neocities, netlify, vercel.',
		)
		// @ts-expect-error - Only the tiers of the default provider are valid without one
		await expect(checkLimits({ folder, tier: 'pro' })).rejects.toThrow(
			'Cloudflare Workers has no "pro" tier. Use one of: free, paid.',
		)
	})
})

describe('finding the build', () => {
	it('should check dist by default', async () => {
		const root = await createFolder({ 'dist/index.html': 1 })
		useWorkingDirectory(root)
		expect(await checkLimits()).toMatchObject({ folder: path.join(root, 'dist') })
	})

	it('should prefer Cloudflare build output for Workers only', async () => {
		const root = await createFolder({
			[`${workerFolder}/assets/index.html`]: 1,
			[`${workerFolder}/bundle/index.js.map`]: 9000,
			[`${workerFolder}/bundle/index.js`]: 3000,
			[`${workerFolder}/worker.config.json`]: workerConfig,
			'dist/index.html': 1,
		})
		useWorkingDirectory(root)

		const report = await checkLimits()
		expect(report).toMatchObject({
			folder: path.join(root, workerFolder, 'assets'),
			worker: path.join(root, workerFolder, 'bundle'),
		})
		expect(getCheck(report, 'workerSize')).toMatchObject({
			actual: 3000,
			status: 'fail',
			usage: [{ path: 'index.js', value: 3000 }],
		})
		expect(getCheck(report, 'sourceMapSize')).toMatchObject({
			actual: 9000,
			note: 'Only applies to uploaded source maps.',
			status: 'warn',
		})
		expect(await checkLimits({ provider: 'cloudflare-pages' })).toMatchObject({
			folder: path.join(root, 'dist'),
			worker: undefined,
		})
	})

	it('should check a Worker without assets', async () => {
		const root = await createFolder({
			[`${workerFolder}/bundle/index.js`]: 100,
			[`${workerFolder}/worker.config.json`]: workerConfig,
		})
		useWorkingDirectory(root)
		const report = await checkLimits()
		expect(report).toMatchObject({ fileCount: 0, folder: undefined, ok: true })
		expect(report.checks.map(({ limit }) => limit)).toEqual(['workerSize'])
	})

	it('should only count files that Cloudflare uploads with a Worker', async () => {
		const files = {
			[`${workerFolder}/bundle/chunks/a.mjs`]: 20,
			[`${workerFolder}/bundle/index.js.map`]: 7,
			[`${workerFolder}/bundle/index.js`]: 10,
			[`${workerFolder}/bundle/nested/data.wasm`]: 300,
			[`${workerFolder}/bundle/unused.webp`]: 5000,
		}
		const modules = { 'nested/data.wasm': { type: 'wasm' } }

		const getSizes = async (config: Record<string, unknown>) => {
			const root = await createFolder({
				...files,
				[`${workerFolder}/worker.config.json`]: JSON.stringify(config),
			})
			const report = await checkLimits({ folder: path.join(root, '.cloudflare/output') })
			return Object.fromEntries(report.checks.map(({ actual, limit }) => [limit, actual]))
		}

		expect(await getSizes({ manifest: { modules, type: 'partial' } })).toEqual({
			sourceMapSize: 7,
			workerSize: 330,
		})
		expect(await getSizes({ manifest: { modules, type: 'complete' } })).toEqual({
			workerSize: 300,
		})
	})

	it('should ignore a bundle without a manifest', async () => {
		const root = await createFolder({
			[`${workerFolder}/assets/index.html`]: 1,
			[`${workerFolder}/bundle/index.js`]: 1,
			[`${workerFolder}/worker.config.json`]: '{}',
		})
		const folder = path.join(root, '.cloudflare/output')
		expect(await checkLimits({ folder })).toMatchObject({ fileCount: 1, worker: undefined })
	})

	it('should count every file of a Worker from somewhere else', async () => {
		const root = await createFolder({
			[`${workerFolder}/bundle/index.js`]: 1,
			[`${workerFolder}/worker.config.json`]: workerConfig,
			'out/index.js': 10,
			'out/model.bin': 200,
		})
		const report = await checkLimits({
			folder: path.join(root, '.cloudflare/output'),
			worker: path.join(root, 'out'),
		})
		expect(getCheck(report, 'workerSize').actual).toBe(210)
	})

	it('should name a Worker configuration it cannot read', async () => {
		const root = await createFolder({ [`${workerFolder}/worker.config.json`]: '{' })
		await expect(checkLimits({ folder: path.join(root, '.cloudflare/output') })).rejects.toThrow(
			`Can't read the Worker configuration in ${path.join(root, workerFolder)}`,
		)
	})

	it('should mention other Workers that would be deployed', async () => {
		const warn = vi.fn<(...data: unknown[]) => void>()
		setLogger({ ...console, warn })
		const root = await createFolder({
			[`${workerFolder}/../.DS_Store`]: 1,
			[`${workerFolder}/../api/bundle/index.js`]: 1,
			[`${workerFolder}/../api/worker.config.json`]: workerConfig,
			[`${workerFolder}/../docs/assets/index.html`]: 1,
			[`${workerFolder}/../docs/worker.config.json`]: '{}',
			[`${workerFolder}/../prerender/worker.config.json`]: '{}',
			[`${workerFolder}/assets/index.html`]: 1,
			[`${workerFolder}/worker.config.json`]: '{}',
		})
		useWorkingDirectory(root)
		await checkLimits()
		const messages = warn.mock.calls.flat().join('\n')
		expect(warn).toHaveBeenCalledTimes(2)
		expect(messages).toContain('"api"')
		expect(messages).toContain('"docs"')
	})

	it('should open Cloudflare build output that is passed as the folder', async () => {
		const root = await createFolder({
			[`${workerFolder}/../api/assets/index.html`]: 1,
			[`${workerFolder}/../api/bundle/index.js`]: 2,
			[`${workerFolder}/../api/worker.config.json`]: workerConfig,
			[`${workerFolder}/assets/index.html`]: 1,
			[`${workerFolder}/bundle/index.js`]: 1,
			[`${workerFolder}/worker.config.json`]: workerConfig,
			'other/index.js': 3,
		})
		setLogger({ ...console, warn: vi.fn<(...data: unknown[]) => void>() })

		const folder = path.join(root, workerFolder, '..', 'api')
		expect(await checkLimits({ folder })).toMatchObject({
			folder: path.join(folder, 'assets'),
			worker: path.join(folder, 'bundle'),
		})
		const worker = path.join(root, 'other')
		expect(await checkLimits({ folder, worker })).toMatchObject({
			folder: path.join(folder, 'assets'),
			worker,
		})
		expect(await checkLimits({ folder: path.join(root, '.cloudflare/output') })).toMatchObject({
			folder: path.join(root, workerFolder, 'assets'),
			worker: path.join(root, workerFolder, 'bundle'),
		})
	})

	it('should fail if a Worker has nothing to deploy', async () => {
		const root = await createFolder({ [`${workerFolder}/worker.config.json`]: '{}' })
		useWorkingDirectory(root)
		await expect(checkLimits()).rejects.toThrow(
			`No "assets" or "bundle" folder in ${path.join(root, workerFolder)}`,
		)
	})

	it('should reject empty paths', async () => {
		await expect(checkLimits({ folder: '' })).rejects.toThrow('path of the build folder is empty')
		await expect(checkLimits({ worker: '' })).rejects.toThrow('path of the Worker is empty')
	})

	it('should measure a Worker file or folder from somewhere else', async () => {
		const root = await createFolder({ 'dist/index.html': 1, 'out/a.js': 1500, 'out/b.wasm': 1000 })
		const folder = path.join(root, 'dist')
		expect(
			getCheck(await checkLimits({ folder, worker: path.join(root, 'out') }), 'workerSize'),
		).toMatchObject({ actual: 2500, status: 'fail' })
		expect(
			getCheck(await checkLimits({ folder, worker: path.join(root, 'out/a.js') }), 'workerSize'),
		).toMatchObject({ actual: 1500, status: 'pass' })
	})

	it('should check only a Worker if there is no build folder', async () => {
		const root = await createFolder({ 'out/a.js': 1 })
		useWorkingDirectory(root)
		const worker = path.join(root, 'out')
		expect(await checkLimits({ worker })).toMatchObject({ folder: undefined, ok: true, worker })
	})

	it('should not look for a folder if it is false', async () => {
		const root = await createFolder({ 'dist/index.html': 1, 'out/a.js': 1 })
		useWorkingDirectory(root)
		const worker = path.join(root, 'out')
		expect(await checkLimits({ folder: false, worker })).toMatchObject({
			fileCount: 0,
			folder: undefined,
			worker,
		})
		await expect(checkLimits({ folder: false })).rejects.toThrow('nothing to check')
	})

	it('should fail if there is nothing to check', async () => {
		const root = await createFolder({ 'file.txt': 1 })
		await mkdir(path.join(root, 'empty'))
		useWorkingDirectory(root)
		await expect(checkLimits()).rejects.toThrow(`No "dist" folder in ${root}`)
		await expect(checkLimits({ folder: path.join(root, 'empty') })).rejects.toThrow(
			'No files to deploy',
		)
		await expect(checkLimits({ folder: path.join(root, 'missing') })).rejects.toThrow(
			'No folder at',
		)
		await expect(checkLimits({ folder: path.join(root, 'file.txt') })).rejects.toThrow(
			'No folder at',
		)
		await expect(checkLimits({ worker: path.join(root, 'missing') })).rejects.toThrow(
			'No Worker at',
		)
	})

	it('should reject a Worker for a provider without Worker limits', async () => {
		const folder = await createFolder({ 'a.js': 1 })
		await expect(checkLimits({ folder, provider: 'netlify', worker: folder })).rejects.toThrow(
			'Netlify has no limit on the size of a Worker',
		)
	})
})

describe('validateOptions', () => {
	it('should accept valid options without a build', () => {
		useWorkingDirectory('/missing')
		expect(() => {
			validateOptions({})
			validateOptions({ folder: 'missing', provider: 'netlify', tier: 'pro', warn: false })
		}).not.toThrow()
	})

	it('should reject options that would fail later', () => {
		expect(() => {
			// @ts-expect-error - Vercel doesn't have this tier
			validateOptions({ provider: 'vercel', tier: 'paid' })
		}).toThrow('Vercel has no "paid" tier. Use one of: free.')
		expect(() => {
			validateOptions({ warn: 0 })
		}).toThrow('Invalid warning threshold "0"')
		expect(() => {
			validateOptions({ provider: 'vercel', warn: false })
		}).toThrow('only a warning')
		expect(() => {
			validateOptions({ provider: 'netlify', worker: 'worker.js' })
		}).toThrow('Netlify has no limit on the size of a Worker')
		expect(() => {
			validateOptions({ folder: '' })
		}).toThrow('The path of the build folder is empty')
		expect(() => {
			validateOptions({ worker: '' })
		}).toThrow('The path of the Worker is empty')
	})
})
