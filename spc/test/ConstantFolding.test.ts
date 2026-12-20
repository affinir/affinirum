import { Affinirum, Type, Value } from "../../src/index.js";

describe("Constant folding test", () => {
	it.each<[string, Value]>([
		["[...never]", []],
		["[...:never]", {}],
	])("keeps the %s literal empty across function calls and evaluations", async (literal, expected) => {
		const expression = new Affinirum(`val f=func():${literal} { ${literal}};[f(),f()]`);
		const first = await expression.evaluate() as Value[];
		expect(first).toEqual([expected, expected]);
		const second = await expression.evaluate() as Value[];
		expect(second).toEqual([expected, expected]);
	});

	it.each<[string, Value[]]>([
		["[]", []],
		["Array.Range(0,2)", [0n, 1n, 2n]],
	])("creates fresh arrays from %s for each function call and evaluation", async (source, expected) => {
		const expression = new Affinirum(`val f=func():[] { ${source}};[f(),f()]`);
		const first = await expression.evaluate() as Value[][];
		expect(first).toEqual([expected, expected]);
		expect(first[0]).not.toBe(first[1]);
		first[0].push(9n);
		expect(first[1]).toEqual(expected);
		const second = await expression.evaluate() as Value[][];
		expect(second).toEqual([expected, expected]);
		expect(second[0]).not.toBe(first[0]);
	});

	it.each([true, false])("creates fresh nested arrays in the selected branch when the condition is %s", async (condition) => {
		const expression = new Affinirum(`val f=func():[] { if ${condition} then {[1,[2]]}else{[3,[4]]}};[f(),f()]`);
		const expected = condition ? [1n, [2n]] : [3n, [4n]];
		const first = await expression.evaluate() as Value[][];
		expect(first).toEqual([expected, expected]);
		expect(first[0]).not.toBe(first[1]);
		expect(first[0][1]).not.toBe(first[1][1]);
		(first[0][1] as Value[]).push(9n);
		expect(first[1]).toEqual(expected);
		const second = await expression.evaluate() as Value[][];
		expect(second).toEqual([expected, expected]);
		expect(second[0]).not.toBe(first[0]);
		expect(second[0][1]).not.toBe(first[0][1]);
	});

	it.each<[boolean, Type, Value]>([
		[true, Type.Integer, 5n],
		[false, Type.String, "fallback"],
	])("selects the compiled branch for condition %s even when a branch is non-constant", async (condition, type, expected) => {
		const expression = new Affinirum(`if ${condition} then {value}else{'fallback'}`, {
			variables: { value: Type.Integer },
		});
		expect(expression.type.equals(type)).toBe(true);
		expect(await expression.evaluate({ value: 5n })).toEqual(expected);
	});

	it("checks the selected result against the expected type after folding", async () => {
		const expression = new Affinirum("if true then {1}else{'other'}", { type: Type.Integer });
		expect(expression.type.equals(Type.Integer)).toBe(true);
		expect(await expression.evaluate()).toBe(1n);
		expect(() => new Affinirum("if false then {1}else{'other'}", { type: Type.Integer }))
			.toThrow(/type string mismatch with expected type integer/);
	});

	it("creates fresh object literals and nested containers for each evaluation", async () => {
		const expression = new Affinirum("[\"items\":[1,2],\"child\":[\"value\":3]]");
		const first = await expression.evaluate() as { items: bigint[], child: { value: bigint } };
		first.items.push(9n);
		first.child.value = 4n;
		const second = await expression.evaluate() as typeof first;
		expect(second).toEqual({ items: [1n, 2n], child: { value: 3n } });
		expect(second).not.toBe(first);
		expect(second.items).not.toBe(first.items);
		expect(second.child).not.toBe(first.child);
	});

	it("creates fresh object results for functions with union return types", async () => {
		const expression = new Affinirum("JSON.Parse('{\"items\":[1]}')");
		const first = await expression.evaluate() as { items: number[] };
		first.items.push(2);
		const second = await expression.evaluate() as typeof first;
		expect(second).toEqual({ items: [1] });
		expect(second).not.toBe(first);
		expect(second.items).not.toBe(first.items);
	});

	it("preserves an existing array value when another binding is reassigned", async () => {
		const expression = new Affinirum("var a:[...integer]=[1];val b=a;a+=[2];[a,b]");
		expect(await expression.evaluate()).toEqual([[1n, 2n], [1n]]);
	});
});
