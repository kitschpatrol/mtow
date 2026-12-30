import { describe, expect, it } from 'vitest'
import { parseHeaders, parseRedirects } from '../src/lib/rules'

const getLineNumbers = (rules: Array<{ line: number }>) => rules.map(({ line }) => line)

describe('parseHeaders', () => {
	it('should count paths with headers as rules', () => {
		const { rules } = parseHeaders(
			[
				'# A comment',
				'/static/*',
				'  Cache-Control: public',
				'  X-Robots-Tag: nosnippet',
				'',
				'https://example.com/*',
				'  ! Access-Control-Allow-Origin',
			].join('\n'),
		)
		expect(getLineNumbers(rules)).toEqual([2, 6])
	})

	it('should not count a path without headers', () => {
		const { rules } = parseHeaders('/empty\n/used\n  X-Test: 1\n/also-empty')
		expect(getLineNumbers(rules)).toEqual([2])
	})

	it('should measure lines without surrounding whitespace', () => {
		const { lines } = parseHeaders('/a\r\n    X-Test: 1  \r\n')
		expect(lines).toMatchObject([
			{ length: 2, line: 1 },
			{ length: 9, line: 2 },
		])
	})

	it('should handle an empty file', () => {
		expect(parseHeaders('')).toEqual({ lines: [], rules: [] })
	})
})

describe('parseRedirects', () => {
	it('should tell static rules from dynamic ones', () => {
		const { dynamicRules, staticRules } = parseRedirects(
			['# A comment', '/a /b', '/c https://example.com/* 301', '/blog/* /posts/:splat'].join('\n'),
		)
		expect(getLineNumbers(staticRules)).toEqual([2, 3])
		expect(getLineNumbers(dynamicRules)).toEqual([4])
	})

	it('should count placeholders as dynamic, but not ports', () => {
		const { dynamicRules, staticRules } = parseRedirects('/a:8080/b /b\n/movies/:title /m/:title')
		expect(getLineNumbers(staticRules)).toEqual([1])
		expect(getLineNumbers(dynamicRules)).toEqual([2])
	})

	it('should count static rules after a dynamic one as dynamic', () => {
		const { dynamicRules, staticRules } = parseRedirects('/a /b\n/x/* /y\n/c /d\n/e /f')
		expect(getLineNumbers(staticRules)).toEqual([1])
		expect(getLineNumbers(dynamicRules)).toEqual([2, 3, 4])
	})

	it.each([
		['a source with a domain', 'https://example.com/* /:splat 301'],
		['too many parts', '/x/* /y 301! Country=us'],
		['no destination', '/x/*'],
		['no destination before a comment', '/x/* # Comment'],
	])('should not count a line with %s', (_reason, line) => {
		const { dynamicRules, lines, staticRules } = parseRedirects(`${line}\n/a /b`)
		expect(getLineNumbers(staticRules)).toEqual([2])
		expect(dynamicRules).toEqual([])
		expect(getLineNumbers(lines)).toEqual([1, 2])
	})

	it('should only look for splats and placeholders in the path of the source', () => {
		const { dynamicRules, staticRules } = parseRedirects(
			'/s?q=* /t\n/a#:b /c\n/d /e/* 301\n/f   /g  302 # See /h/*',
		)
		expect(getLineNumbers(staticRules)).toEqual([1, 2, 3, 4])
		expect(dynamicRules).toEqual([])
	})

	it('should handle an empty file', () => {
		expect(parseRedirects('\n\n')).toEqual({ dynamicRules: [], lines: [], staticRules: [] })
	})
})
