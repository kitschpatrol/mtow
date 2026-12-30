import { existsSync } from 'node:fs'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, expect, it } from 'vitest'
import type { Report } from '../src/lib'
import { checkLimits } from '../src/lib'

const baselinePath = path.resolve(import.meta.dirname, 'benchmarks/baseline.json')
const folderCount = 100
const filesPerFolder = 200

let root: string

beforeAll(async () => {
	root = await mkdtemp(path.join(os.tmpdir(), 'mtow-bench-'))
	for (let i = 0; i < folderCount; i++) {
		const folder = path.join(root, `${i}`)
		await mkdir(folder)
		await Promise.all(
			Array.from({ length: filesPerFolder }, async (_, j) =>
				writeFile(path.join(folder, `${j}.html`), 'x'),
			),
		)
	}
})

afterAll(async () => {
	await rm(root, { force: true, recursive: true })
})

it('check 20,000 files', { timeout: 60_000 }, async ({ bench }) => {
	const writeBaseline = process.env.npm_lifecycle_event === 'bench:baseline'
	let report: Report | undefined
	const current = bench(
		'current',
		{ writeResult: writeBaseline ? baselinePath : undefined },
		async () => {
			report = await checkLimits({ folder: root })
		},
	)

	if (!writeBaseline && existsSync(baselinePath)) {
		// Vitest 5 comparisons are not test declarations.
		// eslint-disable-next-line test/expect-expect, test/valid-title
		await bench.compare(current, bench.from('baseline', baselinePath))
	} else {
		await current.run()
	}

	expect(report?.fileCount).toBe(folderCount * filesPerFolder)
})
