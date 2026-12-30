/* eslint-disable ts/naming-convention -- Keys are file names */

import { symlink } from 'node:fs/promises'
import path from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { setLogger } from '../src/lib'
import { scanFolder } from '../src/lib/scan'
import { createFolder } from './helpers'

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

	it('should follow links to files, but not to folders', async () => {
		const target = await createFolder({ 'large.bin': 500 })
		const root = await createFolder({ 'page.html': 1 })
		await symlink(path.join(target, 'large.bin'), path.join(root, 'link.bin'))
		await symlink(target, path.join(root, 'folder'))
		await symlink(root, path.join(root, 'loop'))
		expect(await scan(root)).toEqual({ 'link.bin': 500, 'page.html': 1 })
	})

	it('should skip broken links with a warning', async () => {
		const warn = vi.fn<(...data: unknown[]) => void>()
		setLogger({ ...console, warn })
		const root = await createFolder({ 'page.html': 1 })
		await symlink(path.join(root, 'missing'), path.join(root, 'broken'))
		expect(await scan(root)).toEqual({ 'page.html': 1 })
		expect(warn).toHaveBeenCalledOnce()
	})

	it('should fail if the folder does not exist', async () => {
		await expect(scan('/does/not/exist')).rejects.toThrow('ENOENT')
	})
})
