import { execFile, spawn } from 'node:child_process'
import { once } from 'node:events'
import { symlink } from 'node:fs/promises'
import path from 'node:path'
import { stripVTControlCharacters } from 'node:util'
import { describe, expect, it } from 'vitest'
import type { Report } from '../src/lib'
import { createFolder } from './helpers'

const cliPath = path.resolve(import.meta.dirname, '../dist/bin/cli.js')
const mebibyte = 1024 ** 2

type Result = { code: number; stderr: string; stdout: string }

async function run(args: string[], cwd?: string): Promise<Result> {
	return new Promise((resolve, reject) => {
		// Messages and colors depend on the environment
		// eslint-disable-next-line ts/naming-convention -- Names of environment variables
		const env = { ...process.env, FORCE_COLOR: undefined, LC_ALL: 'en_US.UTF-8' }
		execFile('node', [cliPath, ...args], { cwd, env }, (error, stdout, stderr) => {
			if (error && typeof error.code !== 'number') {
				reject(new Error(error.message))
				return
			}

			resolve({ code: typeof error?.code === 'number' ? error.code : 0, stderr, stdout })
		})
	})
}

const VERSION_REGEX = /^\d+\.\d+\.\d+$/v

describe('information', () => {
	it.each(['--version', '-v'])('should print the version with %s', async (flag) => {
		const { code, stdout } = await run([flag])
		expect(code).toBe(0)
		expect(stdout.trim()).toMatch(VERSION_REGEX)
	})

	it.each(['--help', '-h'])('should print help with %s', async (flag) => {
		const { code, stdout } = await run([flag])
		expect(code).toBe(0)
		expect(stdout).toContain('mtow [folder]')
		expect(stdout).toContain('--provider')
	})
})

describe('checks', () => {
	it('should check dist and exit with 0 if it fits', async () => {
		const root = await createFolder({ 'dist/index.html': 10 })
		const { code, stderr, stdout } = await run([], root)
		expect({ code, stderr }).toEqual({ code: 0, stderr: '' })
		expect(stdout).toContain('Cloudflare Workers (Free)')
		expect(stdout).toContain('1 file, 10 B in dist')
		expect(stdout).toContain('Within all limits.')
	})

	it('should name files over a limit and exit with 1', async () => {
		const root = await createFolder({ 'site/index.html': 10, 'site/video.mp4': 26 * mebibyte })
		const { code, stdout } = await run(['site'], root)
		expect(code).toBe(1)
		expect(stdout).toContain('26 MiB  video.mp4')
		expect(stdout).toContain('Over 1 limit.')
	})

	it('should warn from the threshold, and fail with --strict', async () => {
		const root = await createFolder({ 'dist/video.mp4': 22 * mebibyte })
		const results = await Promise.all([
			run([], root),
			run(['--warn', '95'], root),
			run(['--warn=95%'], root),
			run(['--no-warn', '--strict'], root),
			run(['--strict'], root),
		])
		expect(results.map(({ code }) => code)).toEqual([0, 0, 0, 0, 1])
		expect(results.map(({ stdout }) => stdout.includes('1 warning.'))).toEqual([
			true,
			false,
			false,
			false,
			true,
		])
	})

	it('should start warning at 80% of a limit', async () => {
		const below = await createFolder({ 'dist/video.mp4': 20 * mebibyte - 1 })
		const at = await createFolder({ 'dist/video.mp4': 20 * mebibyte })
		const results = await Promise.all([run([], below), run([], at)])
		expect(results.map(({ stdout }) => stdout.includes('1 warning.'))).toEqual([false, true])
	})

	it('should check the limits of the provider and tier', async () => {
		const root = await createFolder({ 'dist/index.html': 1 })
		const { code, stdout } = await run(['-p', 'netlify', '-t', 'pro'], root)
		expect(code).toBe(0)
		expect(stdout).toContain('Netlify (Pro)')
	})

	it('should use the last value of a repeated option', async () => {
		const root = await createFolder({ 'dist/index.html': 1 })
		const { code, stdout } = await run(['--tier', 'free', '--tier', 'paid'], root)
		expect(code).toBe(0)
		expect(stdout).toContain('Cloudflare Workers (Paid)')
	})

	it('should check a Worker', async () => {
		const root = await createFolder({ 'dist/index.html': 1, 'out/index.js': 1000 })
		const { code, stdout } = await run(['--worker', 'out'], root)
		expect(code).toBe(0)
		expect(stdout).toContain('Worker in out')
		expect(stdout).toContain('Worker size')
	})

	it('should print only JSON with --json', async () => {
		const root = await createFolder({ 'dist/index.html': 10 })
		const { code, stdout } = await run(['--json', '--provider', 'github-pages'], root)
		expect(code).toBe(0)
		expect(JSON.parse(stdout) as Report).toMatchObject({
			fileCount: 1,
			folder: path.join(root, 'dist'),
			ok: true,
			provider: 'github-pages',
			tier: 'free',
			totalSize: 10,
		})
	})

	it('should only check the Worker with --no-folder', async () => {
		const root = await createFolder({ 'build/index.js': 10, 'dist/video.mp4': 26 * mebibyte })
		const { code, stdout } = await run(['--no-folder', '--worker', 'build'], root)
		expect(code).toBe(0)
		expect(stdout).toContain('Worker in build')
		expect(stdout).not.toContain('dist')
	})

	it('should exit with 1 for a failure with --json', async () => {
		const root = await createFolder({ 'dist/video.mp4': 26 * mebibyte })
		const { code, stdout } = await run(['--json'], root)
		expect(code).toBe(1)
		expect(JSON.parse(stdout) as Report).toMatchObject({ ok: false })
	})

	it('should keep log messages out of the output', async () => {
		const root = await createFolder({ 'dist/index.html': 1 })
		await symlink(path.join(root, 'missing'), path.join(root, 'dist/broken'))
		const { stderr, stdout } = await run(['--json', '--verbose'], root)
		expect(JSON.parse(stdout) as Report).toMatchObject({ fileCount: 1, ok: true })
		expect(stderr).toContain('Checking')
		expect(stderr).toContain('Skipping broken link')
		expect(stderr).toBe(stripVTControlCharacters(stderr))
	})

	it('should not mind if nothing reads the output', async () => {
		const root = await createFolder({ 'dist/index.html': 1 })
		const child = spawn('node', [cliPath], { cwd: root })
		child.stdout.destroy()
		let stderr = ''
		child.stderr.setEncoding('utf8').on('data', (data: string) => {
			stderr += data
		})
		const [code] = (await once(child, 'close')) as [number]
		expect({ code, stderr }).toEqual({ code: 0, stderr: '' })
	})
})

describe('errors', () => {
	it.each([
		[['missing'], 'No folder at'],
		[[], 'No "dist" folder in'],
		[[''], 'The path of the build folder is empty'],
		[['--worker', ''], 'The path of the Worker is empty'],
		[['--no-worker'], 'There is no --no-worker option'],
		[['--provider'], 'Not enough arguments following: provider'],
		[['-t', '--strict'], 'Not enough arguments following: t'],
		[['--provider', 'geocities'], 'Choices: '],
		[['--provider', 'cloudflare-pages', '--worker', '.'], 'has no limit on the size of a Worker'],
		[['--warn', 'lots'], 'Invalid --warn value "lots"'],
		[['--warn', '0'], 'Invalid warning threshold "0"'],
		[['--unknown'], 'Unknown argument: unknown'],
	])('should exit with 2 for %j', async (args, message) => {
		const { code, stderr, stdout } = await run(args, await createFolder())
		expect({ code, stdout }).toEqual({ code: 2, stdout: '' })
		expect(stderr).toContain(message)
	})
})
