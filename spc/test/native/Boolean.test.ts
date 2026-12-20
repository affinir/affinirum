import { Affinirum, Type } from "../../../src/index.js";
import { runAffinirumTests } from "../../util/AffinirumTest.js";

describe("Boolean function test", () => {
	runAffinirumTests([
		{
			script: "!b",
			cases: [
				{ values: { b: true }, result: false },
				{ values: { b: false }, result: true },
			],
		},
		{
			script: "Boolean.Not(b)",
			cases: [
				{ values: { b: true }, result: false },
				{ values: { b: false }, result: true },
			],
		},
		{
			script: "a.Boolean()",
			cases: [
				{ values: { a: new Date(0) }, result: false },
				{ values: { a: new Date(123) }, result: true },
				{ values: { a: Number.NaN }, result: false },
				{ values: { a: 0 }, result: false },
				{ values: { a: -1.5 }, result: true },
				{ values: { a: 0n }, result: false },
				{ values: { a: 1n }, result: true },
			],
		},
		{
			script: "Boolean.And(a, b, c)",
			cases: [
				{ values: { a: true, b: true, c: true }, result: true },
				{ values: { a: true, b: false, c: true }, result: false },
			],
		},
		{
			script: "i==0 & Boolean.And(b, c, true)",
			cases: [
				{ values: { i: 1, b: true, c: true }, result: false },
				{ values: { i: 0, b: true, c: false }, result: false },
				{ values: { i: 0, b: true, c: true }, result: true },
			],
		},
		{
			script: "Boolean.Or(a, b, c)",
			cases: [
				{ values: { a: false, b: false, c: false }, result: false },
				{ values: { a: false, b: true, c: false }, result: true },
			],
		},
		{
			script: "i==0 | Boolean.Or(b, c, false)",
			cases: [
				{ values: { i: 1, b: true, c: false }, result: true },
				{ values: { i: 0, b: false, c: false }, result: true },
				{ values: { i: 1, b: false, c: false }, result: false },
			],
		},
		{
			script: "Boolean.Decode(v.Encode())",
			cases: [
				{ values: { v: true }, result: true },
				{ values: { v: false }, result: false },
			],
		},
		{
			script: "Boolean.Decode(v, offset)",
			cases: [
				{ values: { v: new Uint8Array([0, 255]).buffer, offset: 0n }, result: false },
				{ values: { v: new Uint8Array([0, 255]).buffer, offset: 1n }, result: true },
				{ values: { v: undefined, offset: undefined }, result: undefined },
				{ values: { v: null, offset: undefined }, result: undefined },
			],
		},
		{
			script: "Boolean.Parse(v)",
			cases: [
				{ values: { v: "true" }, result: true },
				{ values: { v: "FALSE" }, result: false },
				{ values: { v: "yes" }, result: undefined },
				{ values: { v: undefined }, result: undefined },
				{ values: { v: null }, result: undefined },
			],
		},
		{
			script: "var x=a;x|=b",
			cases: [
				{ values: { a: true, b: false }, result: true },
				{ values: { a: false, b: true }, result: true },
				{ values: { a: false, b: false }, result: false },
				{ values: { a: true, b: true }, result: true },
			],
		},
		{
			script: "var x=a;x&=b",
			cases: [
				{ values: { a: true, b: false }, result: false },
				{ values: { a: false, b: true }, result: false },
				{ values: { a: false, b: false }, result: false },
				{ values: { a: true, b: true }, result: true },
			],
		},
	]);
	it.each<[string, boolean, boolean, number]>([
		["&=", false, false, 0],
		["|=", true, true, 0],
		["&=", true, false, 1],
		["|=", false, true, 1],
	])("evaluates the RHS only when needed for %s with initial value %s", async (operator, initial, expected, expectedCalls) => {
		let calls = 0;
		const expression = new Affinirum(`var value=${initial};[value${operator}produce(),value]`, {
			variables: { produce: Type.functionType([[Type.Boolean, []]], { volatile: true }) },
		});
		expect(await expression.evaluate({
			produce: () => {
				++calls;
				if (expectedCalls === 0) {
					throw new Error("RHS must be skipped");
				}
				return !initial;
			},
		})).toEqual([expected, expected]);
		expect(calls).toBe(expectedCalls);
	});
	it.each([
		"Boolean.And([true,false])",
		"Boolean.Or(false,[true])",
		"[false] and true",
		"[false] & true",
		"[true] or false",
		"[true] | false",
	])("rejects Boolean array arguments in %s", (source) => {
		expect(() => new Affinirum(source)).toThrow(/mismatch with expected type boolean/);
	});
	it.each<[string, boolean]>([
		["Boolean.And(true,false,check())", false],
		["Boolean.Or(false,true,check())", true],
	])("short-circuits after a later decisive argument in %s", async (source, expected) => {
		const expression = new Affinirum(source, {
			variables: { check: Type.functionType([[Type.Boolean, []]], { volatile: true }) },
		});
		expect(await expression.evaluate({ check: () => { throw new Error("unexpected RHS evaluation"); } })).toBe(expected);
	});
});
