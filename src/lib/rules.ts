/**
 * Counts rules in `_headers` and `_redirects` files the way Cloudflare's
 * parsers do. See `parseHeaders.ts` and `parseRedirects.ts` in
 * https://github.com/cloudflare/workers-sdk/tree/main/packages/workers-shared/utils/configuration.
 */

export type RuleLine = {
	/** Length in characters, without surrounding whitespace. */
	length: number
	/** Line number in the file, starting from 1. */
	line: number
}

type ParsedLine = RuleLine & { text: string }

const headerPathPattern = /^(?:\S+:\/\/|\/)/v
const dynamicPathPattern = /\*|:[A-Za-z]/v
const whitespacePattern = /\s/v

function parseLines(content: string): ParsedLine[] {
	return content
		.split('\n')
		.map((line, index) => ({ length: line.trim().length, line: index + 1, text: line.trim() }))
		.filter(({ text }) => text !== '' && !text.startsWith('#'))
}

/**
 * Find the rules in a `_headers` file. A rule is a path followed by at least
 * one header, and is reported at the line of its path.
 */
export function parseHeaders(content: string): { lines: RuleLine[]; rules: RuleLine[] } {
	const lines = parseLines(content)
	const rules: RuleLine[] = []
	let path: RuleLine | undefined

	for (const line of lines) {
		if (headerPathPattern.test(line.text)) {
			path = line
		} else if (path !== undefined) {
			rules.push(path)
			path = undefined
		}
	}

	return { lines, rules }
}

/**
 * Find the rules in a `_redirects` file.
 *
 * Rules with a splat or placeholder in their source path are dynamic. So is
 * every rule after the first dynamic one, which is why static rules belong at
 * the top of the file.
 */
export function parseRedirects(content: string): {
	dynamicRules: RuleLine[]
	lines: RuleLine[]
	staticRules: RuleLine[]
} {
	const lines = parseLines(content)
	const firstDynamic = lines.findIndex(({ text }) =>
		dynamicPathPattern.test(text.split(whitespacePattern, 1)[0] ?? ''),
	)
	const staticCount = firstDynamic === -1 ? lines.length : firstDynamic

	return {
		dynamicRules: lines.slice(staticCount),
		lines,
		staticRules: lines.slice(0, staticCount),
	}
}
