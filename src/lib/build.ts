import { readdir, readFile, stat } from 'node:fs/promises'
import path from 'node:path'
import type { ProviderName } from './providers'
import { log } from './log'

/** What a deployment uploads. It has a folder, a Worker, or both. */
export type Build = {
	/** Absolute path of the folder with the site's files. */
	folder: string | undefined
	/**
	 * Whether a file in the Worker's folder gets uploaded. Defaults to all of
	 * them.
	 */
	isModule?: IsModule | undefined
	/** Absolute path of the Worker's code, either a file or a folder. */
	worker: string | undefined
}

/** Takes a path relative to the Worker's folder, with forward slashes. */
export type IsModule = (modulePath: string) => boolean

const defaultFolder = 'dist'

// Cloudflare's Build Output Specification, written by `cf build` and `@cloudflare/vite-plugin`
const outputFolder = path.join('.cloudflare', 'output')
const workersFolder = path.join('v1', 'workers')
const defaultWorker = 'default'
const workerConfigFile = 'worker.config.json'

// See `inferModuleType` in `@cloudflare/build-output-utils`
const inferredModulePattern = /\.(?:js|map|mjs)$/v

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

/**
 * Find out which files in a Worker's bundle get uploaded. Build tools also
 * leave files there that Cloudflare ignores, like images.
 *
 * @returns Undefined if the Worker has no code
 */
async function readManifest(configFile: string): Promise<IsModule | undefined> {
	type WorkerConfig = {
		/** Missing if there are only static assets. */
		manifest?: { modules?: Record<string, unknown>; type: 'complete' | 'partial' }
	}

	let config: WorkerConfig
	try {
		config = JSON.parse(await readFile(configFile, 'utf8')) as WorkerConfig
	} catch (error) {
		throw new Error(`Can't read the Worker configuration in ${configFile}`, { cause: error })
	}

	const { manifest } = config
	if (manifest === undefined) {
		return undefined
	}

	const { modules = {}, type } = manifest
	return (modulePath) =>
		Object.hasOwn(modules, modulePath) ||
		(type === 'partial' && inferredModulePattern.test(modulePath))
}

/** Tell apart a plain build folder and a Worker in Cloudflare's build output. */
async function openFolder(folder: string): Promise<Build> {
	const configFile = path.join(folder, workerConfigFile)
	if ((await getType(configFile)) === undefined) {
		return { folder, worker: undefined }
	}

	const assets = path.join(folder, 'assets')
	const bundle = path.join(folder, 'bundle')
	const isModule = await readManifest(configFile)
	return {
		folder: (await getType(assets)) === 'folder' ? assets : undefined,
		isModule,
		worker: isModule !== undefined && (await getType(bundle)) === 'folder' ? bundle : undefined,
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
 *   it. False if there's only a Worker.
 * @param worker - Bundled Worker code from somewhere else
 * @throws {Error} If there's nothing to check
 */
export async function findBuild(
	provider: ProviderName,
	folder?: false | string,
	worker?: string,
): Promise<Build> {
	const resolvedWorker = worker === undefined ? undefined : await resolveWorker(worker)
	if (folder === false) {
		if (resolvedWorker === undefined) {
			throw new Error('There is nothing to check without a build folder or a Worker.')
		}

		return { folder: undefined, worker: resolvedWorker }
	}

	const resolvedFolder =
		folder === undefined ? await findDefaultFolder(provider) : await resolveFolder(folder)

	if (resolvedFolder !== undefined) {
		const build = await openFolder(resolvedFolder)
		const codePath = resolvedWorker ?? build.worker
		if (codePath === undefined && build.folder === undefined) {
			throw new Error(`No "assets" or "bundle" folder in ${resolvedFolder}`)
		}

		return {
			folder: build.folder,
			// The manifest doesn't apply to code from somewhere else
			isModule: resolvedWorker === undefined ? build.isModule : undefined,
			worker: codePath,
		}
	}

	if (resolvedWorker !== undefined) {
		return { folder: undefined, worker: resolvedWorker }
	}

	throw new Error(
		`No "${defaultFolder}" folder in ${process.cwd()}. Build your site first, or pass the path of the folder to check.`,
	)
}
