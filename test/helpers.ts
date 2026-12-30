import { mkdir, mkdtemp, realpath, rm, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { onTestFinished } from 'vitest'

/**
 * Create a temporary folder that's removed when the current test finishes.
 *
 * @param files - File contents by relative path. A number creates a file of
 *   that many bytes.
 */
export async function createFolder(files: Record<string, number | string> = {}): Promise<string> {
	const root = await realpath(await mkdtemp(path.join(os.tmpdir(), 'mtow-test-')))
	onTestFinished(async () => {
		await rm(root, { force: true, recursive: true })
	})

	for (const [name, content] of Object.entries(files)) {
		const file = path.join(root, name)
		await mkdir(path.dirname(file), { recursive: true })
		await writeFile(file, typeof content === 'number' ? new Uint8Array(content) : content)
	}

	return root
}

/** Create a number of empty files, keyed by path. */
export function createFiles(count: number, prefix = ''): Record<string, string> {
	return Object.fromEntries(Array.from({ length: count }, (_, i) => [`${prefix}${i}.txt`, '']))
}
