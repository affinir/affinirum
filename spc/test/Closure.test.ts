import { Affinirum, Type } from "../../src/index.js";

describe("Closure test", () => {
	it("keeps captures from separate factory calls independent", async () => {
		const expression = new Affinirum("val make=func(n:integer):f():{integer} { func():integer { n}};val f=make(7);val g=make(9);[f(),g(),f()]");
		expect<unknown>(await expression.evaluate()).toEqual([7n, 9n, 7n]);
	});

	it("shares mutable captured variables between sibling closures", async () => {
		const expression = new Affinirum("val make=func():[:] { var n=0;[\"increment\":func():integer { n+=1},\"read\":func():integer { n}]};val counter=make();[counter.read(),counter.increment(),counter.read(),counter.increment(),counter.read()]");
		expect<unknown>(await expression.evaluate()).toEqual([0n, 1n, 1n, 2n, 2n]);
	});

	it("exposes captured updates during nested closure calls", async () => {
		const expression = new Affinirum("val make=func():[:] { var n=0;val read=func():integer { n};[\"increment\":func():integer { n+=1;read()},\"read\":read]};val counter=make();[counter.increment(),counter.increment(),counter.read()]");
		expect<unknown>(await expression.evaluate()).toEqual([1n, 2n, 2n]);
	});

	it("keeps closures from separate evaluations independent", async () => {
		const expression = new Affinirum("var n=7;func():integer { n+=1}");
		const first = await expression.evaluate() as () => bigint;
		expect(first()).toBe(8n);
		const second = await expression.evaluate() as () => bigint;
		expect(second()).toBe(8n);
		expect(first()).toBe(9n);
		expect(second()).toBe(9n);
	});

	it("keeps assignments in an uncalled function out of enclosing type inference", async () => {
		const expression = new Affinirum("var x:integer|string=1;val f=func():string { x='two'};(x:integer)-1");
		expect(expression.type.equals(Type.Integer)).toBe(true);
		expect(await expression.evaluate()).toBe(0n);
	});

	it.each([
		"val read=func():integer { (x:string).Length};x='two';read()",
		"val change=func():string { x='two'};change();(x:string).Length",
	])("checks captured reads against the fixed declaration in %s", async (script) => {
		const expression = new Affinirum("var x:integer|string=1;" + script);
		expect(await expression.evaluate()).toBe(3n);
	});

	it("includes input uses from an uncalled function", async () => {
		const expression = new Affinirum("val f=func():(float|integer) { value-1};value.Length");
		expect(expression.variables().value.equals(Type.union(Type.Number, Type.OptionalIterable))).toBe(true);
		expect(expression.type.equals(Type.Integer)).toBe(true);
		expect(await expression.evaluate({ value: "kept" })).toBe(4n);
	});

	it("keeps a captured parameter's declared type across nested functions", async () => {
		const expression = new Affinirum("func(value:integer|string):(integer|string) { value=1;val change=func():string { value='two'};value}");
		const type = Type.union(Type.Integer, Type.String);
		expect(expression.type.equals(Type.functionType([[type, [type]]]))).toBe(true);
		const func = await expression.evaluate() as (value: bigint | string) => bigint | string;
		expect(func(0n)).toBe(1n);
		expect(func("one")).toBe(1n);
	});
});
