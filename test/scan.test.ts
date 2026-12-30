/* eslint-disable ts/naming-convention -- Keys are file names */

import { readdir, rm, stat, symlink } from 'node:fs/promises'
import path from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { setLogger } from '../src/lib'
import { scanFolder } from '../src/lib/scan'
import { createFolder } from './helpers'

// Lets a test change files in the middle of a scan
vi.mock('node:fs/promises', { spy: true })

async function scan(root: string, ignorePatterns?: string[]): Promise<Record<string, number>> {
	const files = await scanFolder(root, ignorePatterns)
	return Object.fromEntries(files.map(({ path: filePath, size }) => [filePath, size]))
}

afterEach(() => {
	setLogger()
})

describe('scanFolder', () => {
	it('should list nested files with their sizes', async () => {
		const root = await createFolder({ '.hidden/a.txt': 1, 'b.txt': 0, 'c/d/e.txt': 300 })
		expect(await scan(root)).toEqual({ '.hidden/a.txt': 1, 'b.txt': 0, 'c/d/e.txt': 300 })
	})

	it('should return nothing for an empty folder', async () => {
		expect(await scan(await createFolder())).toEqual({})
	})

	it('should leave out ignored files and folders', async () => {
		const root = await createFolder({
			_headers: 1,
			'nested/_headers': 1,
			'nested/node_modules/a.js': 1,
			'node_modules/b.js': 1,
			'page.html': 1,
		})
		expect(await scan(root, ['/_headers', 'node_modules'])).toEqual({
			'nested/_headers': 1,
			'page.html': 1,
		})
	})

	it('should support negated patterns', async () => {
		const root = await createFolder({ '.env': 1, '.well-known/security.txt': 1 })
		expect(await scan(root, ['.*', '!.well-known'])).toEqual({ '.well-known/security.txt': 1 })
	})

	it('should follow links to files and folders', async () => {
		const target = await createFolder({ 'large.bin': 500, 'nested/a.txt': 2 })
		const root = await createFolder({ 'page.html': 1 })
		await symlink(path.join(target, 'large.bin'), path.join(root, 'link.bin'))
		await symlink(target, path.join(root, 'first'))
		await symlink(target, path.join(root, 'second'))
		await symlink(target, path.join(root, 'ignored'))
		expect(await scan(root, ['ignored/'])).toEqual({
			'first/large.bin': 500,
			'first/nested/a.txt': 2,
			'link.bin': 500,
			'page.html': 1,
			'second/large.bin': 500,
			'second/nested/a.txt': 2,
		})
	})

	it('should stop at links that loop, with a warning', async () => {
		const warn = vi.fn<(...data: unknown[]) => void>()
		setLogger({ ...console, warn })
		const root = await createFolder({ 'a/b/c.txt': 1 })
		const other = await createFolder({ 'd.txt': 1 })
		await symlink(root, path.join(root, 'a/b/root'))
		await symlink(path.join(root, 'a'), path.join(root, 'a/b/parent'))
		await symlink(other, path.join(root, 'other'))
		await symlink(root, path.join(other, 'back'))
		expect(await scan(root)).toEqual({ 'a/b/c.txt': 1, 'other/d.txt': 1 })
		expect(warn).toHaveBeenCalledTimes(3)
	})

	it('should scan a folder that is a link itself', async () => {
		const target = await createFolder({ 'a/b.txt': 1 })
		const root = await createFolder()
		await symlink(target, path.join(target, 'a/loop'))
		await symlink(target, path.join(root, 'dist'))
		setLogger({ ...console, warn: vi.fn<(...data: unknown[]) => void>() })
		expect(await scan(path.join(root, 'dist'))).toEqual({ 'a/b.txt': 1 })
	})

	it('should skip broken links with a warning', async () => {
		const warn = vi.fn<(...data: unknown[]) => void>()
		setLogger({ ...console, warn })
		const root = await createFolder({ 'page.html': 1 })
		await symlink(path.join(root, 'missing'), path.join(root, 'broken'))
		expect(await scan(root)).toEqual({ 'page.html': 1 })
		expect(warn).toHaveBeenCalledOnce()
	})

	it('should skip files and folders that are deleted during the scan', async () => {
		const root = await createFolder({ 'kept.txt': 1, 'nested/file.txt': 1, 'other/file.txt': 1 })
		vi.mocked(stat).mockImplementationOnce(async (file) => {
			await rm(file)
			return stat(file)
		})
		expect(Object.keys(await scan(path.join(root, 'nested')))).toEqual([])

		vi.mocked(readdir).mockImplementationOnce(async (folder, options) => {
			const entries = await readdir(folder, options)
			await rm(path.join(root, 'other'), { recursive: true })
			return entries
		})
		expect(await scan(root)).toEqual({ 'kept.txt': 1 })
	})

	it('should fail if the folder does not exist', async () => {
		await expect(scan('/does/not/exist')).rejects.toThrow('ENOENT')
	})
})
