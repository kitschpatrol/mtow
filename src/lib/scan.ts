import type { Dirent } from 'node:fs'
import ignore from 'ignore'
import { readdir, stat } from 'node:fs/promises'
import path from 'node:path'
import { log } from './log'

export type ScannedFile = {
	/** Path relative to the scanned folder, with forward slashes. */
	path: string
	/** Size in bytes. */
	size: number
}

/**
 * List every file in a folder with its size, in no particular order.
 *
 * Links to files count as the files they point to. Links to folders are
 * skipped, since they can loop.
 *
 * @param root - Folder to scan
 * @param ignorePatterns - Files to leave out, in `.gitignore` syntax
 */
export async function scanFolder(
	root: string,
	ignorePatterns: readonly string[] = [],
): Promise<ScannedFile[]> {
	const files: ScannedFile[] = []
	const ignored = ignore().add(ignorePatterns)

	const visit = async (entry: Dirent, parentPath: string): Promise<void> => {
		const relativePath = `${parentPath}${entry.name}`

		if (entry.isDirectory()) {
			if (!ignored.ignores(`${relativePath}/`)) {
				await walk(`${relativePath}/`)
			}

			return
		}

		if (ignored.ignores(relativePath)) {
			return
		}

		try {
			const stats = await stat(path.join(root, relativePath))
			if (stats.isFile()) {
				files.push({ path: relativePath, size: stats.size })
			}
		} catch (error) {
			if (!entry.isSymbolicLink()) {
				throw error
			}

			log.warn(`Skipping broken link: ${path.join(root, relativePath)}`)
		}
	}

	const walk = async (relativePath: string): Promise<void> => {
		const entries = await readdir(path.join(root, relativePath), { withFileTypes: true })
		await Promise.all(entries.map(async (entry) => visit(entry, relativePath)))
	}

	await walk('')
	return files
}
