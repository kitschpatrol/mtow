import type { Dirent } from 'node:fs'
import ignore from 'ignore'
import { readdir, realpath, stat } from 'node:fs/promises'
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
 * Links count as the files and folders they point to, since hosts and their
 * tools upload them that way. A link to a folder that contains it is skipped.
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

	// Real paths of the folders that lead to an entry show whether a link loops
	const visit = async (
		entry: Dirent,
		parentPath: string,
		realParents: readonly string[],
	): Promise<void> => {
		const relativePath = `${parentPath}${entry.name}`
		const absolutePath = path.join(root, relativePath)

		if (entry.isDirectory()) {
			await walk(`${relativePath}/`, [
				...realParents,
				path.join(realParents.at(-1) ?? root, entry.name),
			])
			return
		}

		if (ignored.ignores(relativePath)) {
			return
		}

		try {
			const stats = await stat(absolutePath)
			if (stats.isFile()) {
				files.push({ path: relativePath, size: stats.size })
				return
			}

			if (!stats.isDirectory()) {
				return
			}
		} catch (error) {
			if (!entry.isSymbolicLink()) {
				throw error
			}

			log.warn(`Skipping broken link: ${absolutePath}`)
			return
		}

		const realFolder = await realpath(absolutePath)
		if (realParents.includes(realFolder)) {
			log.warn(`Skipping link to a folder that contains it: ${absolutePath}`)
			return
		}

		await walk(`${relativePath}/`, [...realParents, realFolder])
	}

	const walk = async (relativePath: string, realFolders: readonly string[]): Promise<void> => {
		if (relativePath !== '' && ignored.ignores(relativePath)) {
			return
		}

		const entries = await readdir(path.join(root, relativePath), { withFileTypes: true })
		await Promise.all(entries.map(async (entry) => visit(entry, relativePath, realFolders)))
	}

	await walk('', [await realpath(root)])
	return files
}
