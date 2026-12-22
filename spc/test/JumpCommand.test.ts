import { Affinirum, Type } from "../../src/index.js";

describe("Jump command test", () => {
	it("rejects a function return in a block outside a function", () => {
		expect(() => new Affinirum("{^1;2}")).toThrow();
	});
	it("returns from each callback without terminating the array operation", async () => {
		const script = new Affinirum("[1,2,3].Derive(->(x:integer):integer { ^x*2})");
		expect<unknown>(await script.evaluate()).toEqual([2n, 4n, 6n]);
	});
	it("points to the return operator when a call argument always returns", () => {
		for (const operator of ["^", "^^"]) {
			const source = `val f=->():integer { Integer.Sum({${operator}7},1);9};f()`;
			expect(() => new Affinirum(source))
				.toThrow(`call argument must be a value at position ${source.indexOf(operator)}:`);
		}
	});
	it("restores function arguments across recursive early returns", async () => {
		const script = new Affinirum("val f=->(n:integer):integer { if n<=1 then {^1};val result=f(n-1);^result*n};f(5)");
		expect(await script.evaluate() as bigint).toBe(120n);
	});
	it("rejects loop jumps in a function with no loop of its own", () => {
		for (const jump of ["exit", "next"]) {
			expect(() => new Affinirum(`while true loop {val f=->():null { ${jump}}; f(); exit}`))
				.toThrow(`unexpected ${jump} outside of a loop`);
		}
	});
	it("uses exit and next in nested loops and conditional branches", async () => {
		const script = new Affinirum("var iteration=0;var visits=0;while iteration<3 loop {iteration+=1;while true loop {visits+=1;exit};if iteration>1|iteration>=3 then {next};visits+=10};[iteration,visits]");
		expect(await script.evaluate()).toEqual([3n, 13n]);
	});
	it("rejects loop jumps outside a loop", () => {
		for (const jump of ["exit", "next"]) {
			expect(() => new Affinirum(jump)).toThrow(`unexpected ${jump} outside of a loop`);
		}
	});
	it("rejects function returns outside a function", () => {
		expect(() => new Affinirum("^42")).toThrow("unexpected ^ outside of a function");
	});
	it.each(["->() { ->42 }", "=>42"])("rejects the former return syntax in %s", (script) => {
		expect(() => new Affinirum(script)).toThrow();
	});
	it("propagates a global return from a callback to the script boundary", async () => {
		const script = new Affinirum("[1,2,3].Derive(->(x:integer):integer { ^^x*2});99");
		expect(await script.evaluate() as bigint).toBe(2n);
	});
	it.each([
		"Integer.Sum({^^'done'},1)",
		"val f=->(a:[integer]):integer { 0};f([^^'done'])",
		"val g=->(a:integer):string { 'fallback'};val f=->(n:integer):integer { n};f(g({^^'done'}))",
	])("rejects a call argument that always exits the script in %s", (source) => {
		expect(() => new Affinirum(source, { type: Type.String })).toThrow(/call argument must be a value/);
	});
	it("checks return types through nested blocks and function boundaries", async () => {
		const invalidReturns: [string, RegExp][] = [
			["val f=->():integer { {if true then {while true loop {{^'bad'}}}};1};f()", /type string mismatch with expected type integer/],
			["val outer=->():integer { val inner=->():string { {^1};'fallback'};1};outer()", /type integer mismatch with expected type string/],
		];
		for (const [script, error] of invalidReturns) {
			expect(() => new Affinirum(script)).toThrow(error);
		}
		for (const script of [
			"val outer=->():integer { val inner=->():string { {^'inner'};'fallback'};inner();{{^7}};0};outer()",
			"val outer=->():integer { val inner=->() { {^'inner'};0};inner();^7};outer()",
		]) {
			expect(await new Affinirum(script).evaluate()).toBe(7n);
		}
	});
	it("checks global returns against the script type through nested blocks and callbacks", async () => {
		for (const script of [
			"{{if true then {while true loop {{^^'bad'}}}}};1",
			"[1,2,3].Derive(->(x:integer):string { {{^^'bad'}}});99",
		]) {
			expect(() => new Affinirum(script, { type: Type.Integer }))
				.toThrow(/type string mismatch with expected type integer/);
		}
		expect(await new Affinirum("[1,2,3].Derive(->(x:integer):string { {{^^x*2}}});99", { type: Type.Integer }).evaluate())
			.toBe(2n);
		expect(await new Affinirum("val f=->():integer { {{^^'done'}}};f();'fallback'", { type: Type.String }).evaluate())
			.toBe("done");
	});
	it("parses and evaluates a global return inside a loop", async () => {
		const script = new Affinirum(`
var i = a;
val r = while i<100 loop {
  if i>50 then {
		800;
		^^i*1000;
	}
	else {
		i+=1
	};
	i*100;
};
r;
		`);
		expect(await script.evaluate({ a: 1n }) as bigint).toBe(51000n);
		expect(await script.evaluate({ a: 200n }) as bigint).toBeUndefined();
	});
	it("parses and evaluates a function return inside a loop", async () => {
		const script = new Affinirum(`
var i = (a:integer);
val f = ->():integer? { while i<100 loop {
  if i>50 then {
		800;
		^i*1000;
	}
	else {
		i+=1
	};
	i*100;
}};
f();
		`);
		expect(await script.evaluate({ a: 1n }) as bigint).toBe(51000n);
		expect(await script.evaluate({ a: 200n }) as bigint).toBeUndefined();
	});
	it("parses and evaluates a loop expression with exit", async () => {
		const script = new Affinirum(`
var i = a;
val r = while i<100 loop {
  if i>50 then {
		800;
		exit;
	}
	else {
		i+=1
	};
	i*100
};
r
		`);
		expect(await script.evaluate({ a: 1n }) as bigint).toBe(5100n);
		expect(await script.evaluate({ a: 200n }) as bigint).toBeUndefined();
	});
	it("parses and evaluates a loop expression with next", async () => {
		const script = new Affinirum(`
var i = a;
val r = while i<100 loop {
  if i==90 then {
		i=555;
		next;
	}
	else { i+=1 };
	i+555
};
r
		`);
		expect(await script.evaluate({ a: 10n }) as bigint).toBe(645n);
		expect(await script.evaluate({ a: 200n }) as bigint).toBeUndefined();
	});
});
