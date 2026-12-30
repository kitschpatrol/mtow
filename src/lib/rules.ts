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
const whitespacePattern = /\s+/v
const trailingCommentPattern = /\s+#.*$/v
const absoluteUrlPattern = /^https:\/{2,}[^\/]/v
const queryPattern = /[?#].*$/v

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
 * Get the source path of a redirect, or undefined if Cloudflare skips the line.
 * It needs a source and a destination, and the source can't have a domain.
 */
function getRedirectSource(text: string): string | undefined {
	const [source = '', ...rest] = text.replace(trailingCommentPattern, '').split(whitespacePattern)
	const isValid = (rest.length === 1 || rest.length === 2) && !absoluteUrlPattern.test(source)
	return isValid ? source.replace(queryPattern, '') : undefined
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
	const dynamicRules: RuleLine[] = []
	const staticRules: RuleLine[] = []

	for (const line of lines) {
		const source = getRedirectSource(line.text)
		if (source === undefined) {
			continue
		}

		if (dynamicRules.length > 0 || dynamicPathPattern.test(source)) {
			dynamicRules.push(line)
		} else {
			staticRules.push(line)
		}
	}

	return { dynamicRules, lines, staticRules }
}
