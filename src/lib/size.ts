const bytesPerUnit = new Map([
	['B', 1],
	['GB', 1000 ** 3],
	['GiB', 1024 ** 3],
	['KB', 1000],
	['KiB', 1024],
	['MB', 1000 ** 2],
	['MiB', 1024 ** 2],
])

const sizePattern = /^(?<amount>\d+(?:\.\d+)?) (?<unit>[A-Za-z]+)$/v

/**
 * Convert a size like "25 MiB" to bytes. Units ending in "iB" are powers of
 * 1024, and the others are powers of 1000.
 */
export function parseSize(size: string): number {
	const { amount, unit = '' } = sizePattern.exec(size)?.groups ?? {}
	const multiplier = bytesPerUnit.get(unit)

	if (amount === undefined || multiplier === undefined) {
		throw new Error(
			`Invalid size "${size}". Use a number, a space, and one of these units: ${bytesPerUnit.keys().toArray().join(', ')}.`,
		)
	}

	return Number(amount) * multiplier
}

/**
 * Format bytes with up to two decimals, in powers of 1024 (MiB) or 1000 (MB).
 */
export function formatSize(bytes: number, isBinary = true): string {
	const base = isBinary ? 1024 : 1000
	const units = isBinary ? ['B', 'KiB', 'MiB', 'GiB'] : ['B', 'KB', 'MB', 'GB']
	let amount = bytes
	let index = 0

	while (index < units.length - 1 && amount >= base) {
		amount /= base
		index += 1
	}

	return `${Number(amount.toFixed(2))} ${units[index]}`
}
