import { Affinirum, Type, Value } from "../../../src/index.js";
import { runAffinirumTests } from "../../util/AffinirumTest.js";

describe("Array function test", () => {
	it("joins arrays in order while preserving nested arrays", async () => {
		const expression = new Affinirum("Array.Join([1,[2,[3]]],[],[4,[5]])");
		expect(await expression.evaluate()).toEqual([1n, [2n, [3n]], 4n, [5n]]);
	});

	it("preserves nested items when joining a single array", async () => {
		const expression = new Affinirum("Array.Join([[1,2],[3,[4]]])");
		expect(await expression.evaluate()).toEqual([[1n, 2n], [3n, [4n]]]);
	});

	it("joins into a fresh array while preserving inputs and nested references", async () => {
		const nested = [1n, 2n];
		const first = [nested];
		const second = [3n];
		const expression = new Affinirum("[first,second,Array.Join(first,second)]");
		const [firstCopy, secondCopy, result] = await expression.evaluate({ first, second }) as Value[][];
		expect(result).toEqual([nested, 3n]);
		expect(result).not.toBe(firstCopy);
		expect(result).not.toBe(secondCopy);
		expect(result[0]).toBe(firstCopy[0]);
		result.push(4n);
		expect(firstCopy).toEqual([[1n, 2n]]);
		expect(secondCopy).toEqual([3n]);
		expect(first).toEqual([[1n, 2n]]);
		expect(second).toEqual([3n]);
		const [, , repeated] = await expression.evaluate({ first, second }) as Value[][];
		expect(repeated).toEqual([nested, 3n]);
		expect(repeated).not.toBe(result);
	});

	it("gives composition callbacks immutable snapshots of the accumulated properties", async () => {
		const expression = new Affinirum("var first:[:]=[:];var second:[:]=[:];val built=['a','b'].Compose(func(acc:[:],key:string):integer { if key=='a' then {first=acc}else{second=acc};1});[first,second,built]");
		const result = await expression.evaluate() as Value[];
		expect(result).toEqual([{}, { a: 1n }, { a: 1n, b: 1n }]);
		expect(result[0]).not.toBe(result[1]);
		expect(result[1]).not.toBe(result[2]);
	});

	runAffinirumTests([
		{
			script: "[a, b, c].Add([1, 2, 3, 4]).Reduce(func(acc:float, v:float|integer):float {  acc + v })",
			cases: [
				{ values: { a: 1, b: 2, c: 3 }, result: 16 },
			],
		},
		{
			script: "Array.Unique(a).Reduce(func (acc,v) { acc+v})",
			cases: [
				{ values: { a: [1, 2, 3, 3, 2, 1] }, result: 6 },
				{ values: { a: ["a", "b", "c", "a", "b", "c"] }, result: "abc" },
			],
		},
		{
			script: "Array.Join(a, b, c)[i]",
			cases: [
				{ values: { a: [10], b: [4], c: [12], i: 0n }, result: 10 },
				{ values: { a: ["a"], b: ["b"], c: ["c"], i: 1n }, result: "b" },
			],
		},
		{
			script: "(Array.Range(start, end)[0]:integer) + (Array.Range(start, end)[1]:integer)",
			cases: [
				{ values: { start: 5n, end: 10n }, result: 11n },
				{ values: { start: -5n, end: -10n }, result: -19n },
			],
		},
		{
			script: "var s:float=0.0;Array.Range(start, end).Derive(func(x:integer):null { s=s+x;null});s",
			cases: [
				{ values: { start: 1n, end: 11n }, result: 66 },
				{ values: { start: -1n, end: -11n }, result: -66 },
			],
		},
		{
			script: "[p,11].Derive(func (a:integer):integer? { val t=10; if (a>10) then {t}else{null} } )[i]",
			cases: [
				{ values: { i: 1n, p: 10n }, result: 10n },
				{ values: { i: 0n, p: 1n }, result: undefined },
			],
		},
		{
			script: "[p,p,1, 2, 3].Derive(func(a:integer?):integer? { a?:10})[1]",
			cases: [
				{ values: { p: undefined }, result: 10n },
				{ values: { p: 0n }, result: 0n },
			],
		},
		{
			script: "arr1.Flatten(depth)[i]",
			cases: [
				{ values: { arr1: [[1], [2, [3]]], depth: 1n, i: 1n }, result: 2 },
				{ values: { arr1: [[1], [2, [3]]], depth: 2n, i: 2n }, result: 3 },
			],
		},
		{
			script: "arr1.Reverse()[i]",
			cases: [
				{ values: { arr1: [1, 2, 3], i: 0n }, result: 3 },
				{ values: { arr1: ["a", "b", "c"], i: 2n }, result: "a" },
			],
		},
		{
			script: "arr1.First(func(v:float, i:integer):boolean { v==2})",
			cases: [
				{ values: { arr1: [1, 2, 3] }, result: 2 },
				{ values: { arr1: [2, 2, 3] }, result: 2 },
				{ values: { arr1: [1, 3, 5] }, result: undefined },
			],
		},
		{
			script: "arr1.Last(func(v:float, i:integer):boolean { (i==1)})",
			cases: [
				{ values: { arr1: [1, 2, 3] }, result: 2 },
				{ values: { arr1: [10, 20, 30] }, result: 20 },
				{ values: { arr1: [1] }, result: undefined },
			],
		},
		{
			script: "arr1.FirstIndex(func(v:float, i:integer):boolean { (v==2)})",
			cases: [
				{ values: { arr1: [1, 2, 3] }, result: 1n },
				{ values: { arr1: [1, 3, 5] }, result: undefined },
			],
		},
		{
			script: "arr1.LastIndex(func(v:float, i:integer):boolean { i==1})",
			cases: [
				{ values: { arr1: [1, 2, 3] }, result: 1n },
				{ values: { arr1: [1] }, result: undefined },
			],
		},
		{
			script: "arr1.Filter(func(v:float, i:integer, a:[]):boolean { (a[i]*i>2)})[1]",
			cases: [
				{ values: { arr1: [1, 1, 5, 4, 1] }, result: 4 },
			],
		},
		{
			script: "arr0.Derive(func(v:float):float { v*2*t}).Filter(func(v:float):boolean { v>5})[1]+[9].Length()",
			cases: [
				{ values: { arr0: [1, 2, 3], t: 2 }, result: 13 },
			],
		},
		{
			script: "keys.Compose(func(acc:[:], key:string):string? { key.CharAt(0)}).\"a\"",
			cases: [
				{ values: { keys: ["a", "b", "c"] }, result: "a" },
				{ values: { keys: ["b", "a"] }, result: "a" },
			],
		},
		{
			script: "Array.Intersection(a, b)[i]",
			cases: [
				{ values: { a: [-1, 2, 1, -2], b: [1, 2], i: 0n }, result: 2 },
				{ values: { a: ["a", "b", "c"], b: ["c", "a"], i: 1n }, result: "c" },
			],
		},
		{
			script: "Array.Difference(a, b)[i]",
			cases: [
				{ values: { a: [-1, -2, 1, 2], b: [1, 2], i: 1n }, result: -2 },
				{ values: { a: ["a", "b"], b: ["b", "c"], i: 1n }, result: "c" },
			],
		},
		{
			script: "arr0.Any(func(a:[:]):boolean { a.i>0 & a.d>0})",
			cases: [
				{ values: { arr0: [{ i: -1, d: -1 }, { i: -1, d: 5 }, { i: 1, d: 1 }] }, result: true }],
		},
		{
			script: "arr0.Any(func(a:float):boolean {  a > 0 } )",
			cases: [
				{ values: { arr0: [1, -2, -3, -4] }, result: true },
				{ values: { arr0: [-1, -2, -3, -4] }, result: false },
			],
		},
		{
			script: "arr0.Every(func(a:float):boolean {  a > 0 } )",
			cases: [
				{ values: { arr0: [1, 2, 3, 4] }, result: true },
				{ values: { arr0: [1, -2, 3, 4] }, result: false },
			],
		},
	]);
});

describe("Range operator", () => {
	it.each<[string, bigint[]]>([
		["1..3", [1n, 2n, 3n]],
		["3 .. 1", [1n, 2n, 3n]],
		["3..3", [3n]],
		["-2..1", [-2n, -1n, 0n, 1n]],
	])("evaluates %s as an inclusive ascending integer array", async (source, expected) => {
		const expression = new Affinirum(source);
		expect(expression.type.equals(Type.arrayType(Type.Integer))).toBe(true);
		expect(await expression.evaluate()).toEqual(expected);
	});

	it.each<[string, Value]>([
		["1+1..2*2", [2n, 3n, 4n]],
		["1..2+1==[1,2,3]", true],
		["[1,2,3]==1..2+1", true],
		["(1..3).Length", 3n],
		["[1..3]", [[1n, 2n, 3n]]],
	])("respects precedence and grouping in %s", async (source, expected) => {
		expect(await new Affinirum(source).evaluate()).toEqual(expected);
	});

	it("infers integer bounds and reevaluates them with the current inputs", async () => {
		const expression = new Affinirum("start..end");
		const variables = expression.variables();
		expect(variables.start.equals(Type.Integer)).toBe(true);
		expect(variables.end.equals(Type.Integer)).toBe(true);
		expect(await expression.evaluate({ start: 1n, end: 3n })).toEqual([1n, 2n, 3n]);
		expect(await expression.evaluate({ start: 4n, end: 2n })).toEqual([2n, 3n, 4n]);
	});

	it.each(["1.0..3", "1..3.0"])("rejects non-integer bounds in %s", (source) => {
		expect(() => new Affinirum(source)).toThrow(/mismatch with expected type integer/);
	});

	it("rejects chained ranges", () => {
		expect(() => new Affinirum("1..2..3")).toThrow(/unexpected expression token/);
	});
});
