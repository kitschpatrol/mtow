import { readdir, stat } from 'node:fs/promises'
import path from 'node:path'
import type { ProviderName } from './providers'
import { log } from './log'

/** What a deployment uploads. At least one of the two is set. */
export type Build = {
	/** Absolute path of the folder with the site's files. */
	folder: string | undefined
	/** Absolute path of the Worker's code, either a file or a folder. */
	worker: string | undefined
}

const defaultFolder = 'dist'

// Cloudflare's Build Output Specification, written by `cf build` and `@cloudflare/vite-plugin`
const outputFolder = path.join('.cloudflare', 'output')
const workersFolder = path.join('v1', 'workers')
const defaultWorker = 'default'
const workerConfigFile = 'worker.config.json'

async function getType(target: string): Promise<'file' | 'folder' | undefined> {
	try {
		const stats = await stat(target)
		return stats.isDirectory() ? 'folder' : 'file'
	} catch (error) {
		if (error instanceof Error && 'code' in error && error.code === 'ENOENT') {
			return undefined
		}

		throw error
	}
}

/** Tell apart a plain build folder and a Worker in Cloudflare's build output. */
async function openFolder(folder: string): Promise<Build> {
	if ((await getType(path.join(folder, workerConfigFile))) === undefined) {
		return { folder, worker: undefined }
	}

	const assets = path.join(folder, 'assets')
	const bundle = path.join(folder, 'bundle')
	return {
		folder: (await getType(assets)) === 'folder' ? assets : undefined,
		worker: (await getType(bundle)) === 'folder' ? bundle : undefined,
	}
}

async function warnAboutOtherWorkers(folder: string): Promise<void> {
	const entries = await readdir(folder, { withFileTypes: true })
	for (const entry of entries) {
		if (!entry.isDirectory() || entry.name === defaultWorker) {
			continue
		}

		const workerFolder = path.join(folder, entry.name)
		const build = await openFolder(workerFolder)
		// Build tools leave a configuration file behind for Workers that aren't deployed
		if (build.folder !== undefined || build.worker !== undefined) {
			log.warn(`Only checking the default Worker. To check "${entry.name}", pass ${workerFolder}`)
		}
	}
}

/** Find the folder of the default Worker in Cloudflare's build output. */
async function findDefaultWorker(folder: string): Promise<string | undefined> {
	const workerFolder = path.join(folder, workersFolder, defaultWorker)
	if ((await getType(path.join(workerFolder, workerConfigFile))) === undefined) {
		return undefined
	}

	await warnAboutOtherWorkers(path.dirname(workerFolder))
	return workerFolder
}

async function findDefaultFolder(provider: ProviderName): Promise<string | undefined> {
	if (provider === 'cloudflare-workers') {
		const workerFolder = await findDefaultWorker(path.resolve(outputFolder))
		if (workerFolder !== undefined) {
			return workerFolder
		}
	}

	const folder = path.resolve(defaultFolder)
	return (await getType(folder)) === 'folder' ? folder : undefined
}

async function resolveFolder(folder: string): Promise<string> {
	// An empty path would resolve to the current directory
	if (folder === '') {
		throw new Error('The path of the build folder is empty.')
	}

	const resolvedFolder = path.resolve(folder)
	if ((await getType(resolvedFolder)) !== 'folder') {
		throw new Error(`No folder at ${resolvedFolder}`)
	}

	return (await findDefaultWorker(resolvedFolder)) ?? resolvedFolder
}

async function resolveWorker(worker: string): Promise<string> {
	if (worker === '') {
		throw new Error('The path of the Worker is empty.')
	}

	const resolvedWorker = path.resolve(worker)
	if ((await getType(resolvedWorker)) === undefined) {
		throw new Error(`No Worker at ${resolvedWorker}`)
	}

	return resolvedWorker
}

/**
 * Find the files to check.
 *
 * @param provider - Decides where to look if there's no folder
 * @param folder - Build folder, `.cloudflare/output`, or a Worker's folder in
 *   it
 * @param worker - Bundled Worker code from somewhere else
 * @throws {Error} If there's nothing to check
 */
export async function findBuild(
	provider: ProviderName,
	folder?: string,
	worker?: string,
): Promise<Build> {
	const resolvedWorker = worker === undefined ? undefined : await resolveWorker(worker)
	const resolvedFolder =
		folder === undefined ? await findDefaultFolder(provider) : await resolveFolder(folder)

	if (resolvedFolder !== undefined) {
		const build = await openFolder(resolvedFolder)
		const codePath = resolvedWorker ?? build.worker
		if (codePath === undefined && build.folder === undefined) {
			throw new Error(`No "assets" or "bundle" folder in ${resolvedFolder}`)
		}

		return { folder: build.folder, worker: codePath }
	}

	if (resolvedWorker !== undefined) {
		return { folder: undefined, worker: resolvedWorker }
	}

	throw new Error(
		`No "${defaultFolder}" folder in ${process.cwd()}. Build your site first, or pass the path of the folder to check.`,
	)
}
