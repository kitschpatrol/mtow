import { describe, expect, it } from 'vitest'
import { formatSize, parseSize } from '../src/lib/size'

describe('parseSize', () => {
	it.each([
		['0 B', 0],
		['10 MB', 10_000_000],
		['25 MiB', 26_214_400],
		['1 GB', 1_000_000_000],
		['1 GiB', 1_073_741_824],
		['1.5 KiB', 1536],
	])('should parse %j', (size, expected) => {
		expect(parseSize(size)).toBe(expected)
	})

	it.each(['', '25', '25MiB', '25 mib', 'MiB', '-1 MiB', '1 TB'])('should reject %j', (size) => {
		expect(() => parseSize(size)).toThrow(`Invalid size "${size}"`)
	})
})

describe('formatSize', () => {
	it.each([
		[0, '0 B'],
		[1023, '1023 B'],
		[1024, '1 KiB'],
		[26_214_400, '25 MiB'],
		[27_262_976, '26 MiB'],
		[5 * 1024 ** 4, '5120 GiB'],
	])('should format %j in powers of 1024', (bytes, expected) => {
		expect(formatSize(bytes)).toBe(expected)
	})

	it.each([
		[999, '999 B'],
		[1000, '1 KB'],
		[1_234_567, '1.23 MB'],
		[1_000_000_000, '1 GB'],
	])('should format %j in powers of 1000', (bytes, expected) => {
		expect(formatSize(bytes, false)).toBe(expected)
	})
})
