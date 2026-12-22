import { Affinirum } from "../../src/index.js";

describe("Reserved words", () => {
	it("rejects reserved words and accepts non-reserved words as identifiers", async () => {
		const reservedWords = [
			"var", "val", "if", "then", "else", "match", "when", "all", "race", "while", "loop", "until", "next", "exit",
			"and", "or", "not", "true", "false", "null", "never", "any", "bool", "boolean", "time", "timestamp",
			"f64", "float", "i64", "integer", "buffer", "string",
		];
		const nonReservedWords = ["case", "default", "do", "exitCount", "funcCount", "nextCount", "f", "p", "func", "function", "proc", "procedure"];

		for (const word of reservedWords) {
			expect(Affinirum.keywords).toContain(word);
			expect(() => new Affinirum(`val ${word} = 1`)).toThrow(/missing variable name/);
			expect(() => new Affinirum(`->(${word}:integer) { 1 }`)).toThrow(/missing function argument name/);
		}
		for (const word of nonReservedWords) {
			expect(Affinirum.keywords).not.toContain(word);
			expect(await new Affinirum(`val ${word} = 2; ${word}`).evaluate()).toBe(2n);
		}
	});
});
