import { Affinirum } from "../../src/index.js";

describe("Block scope test", () => {
	it.each<[string, bigint | undefined]>([
		["{}", undefined],
		["{(7)}", 7n],
		["{(7);}", 7n],
		["{(7:integer)}", 7n],
		["if {(true)} then {7}else{0}", 7n],
		["val f=func(n:integer):integer { n+1};{(f(6))}", 7n],
	])("evaluates an ordinary block in %s", async (source, expected) => {
		expect(await new Affinirum(source).evaluate()).toBe(expected);
	});

	it("captures a separate local binding for each loop iteration", async () => {
		const expression = new Affinirum("var first:f():{integer}=func():integer { -1};var second:f():{integer}=first;var i=0;while i<2 loop {val n=i;if i==0 then {first=func():integer { n}}else{second=func():integer { n}};i+=1};[first(),second()]");
		expect<unknown>(await expression.evaluate()).toEqual([0n, 1n]);
	});

	it("keeps mutable captures from separate loop iterations independent", async () => {
		const expression = new Affinirum("var first:f():{integer}=func():integer { -1};var second:f():{integer}=first;var i=0;while i<2 loop {var n=i;if i==0 then {first=func():integer { n+=1}}else{second=func():integer { n+=1}};i+=1};[first(),second(),first(),second()]");
		expect<unknown>(await expression.evaluate()).toEqual([1n, 2n, 2n, 3n]);
	});

	it("continues sharing captured variables declared outside the loop body", async () => {
		const expression = new Affinirum("var first:f():{integer}=func():integer { -1};var second:f():{integer}=first;var i=0;while i<2 loop {if i==0 then {first=func():integer { i}}else{second=func():integer { i}};i+=1};[first(),second()]");
		expect<unknown>(await expression.evaluate()).toEqual([2n, 2n]);
	});

	it("evaluates a block containing only a local declaration", async () => {
		const expression = new Affinirum("{val n=7}");
		expect(await expression.evaluate() as bigint).toBe(7n);
	});

	it("initializes unassigned block locals again on each iteration", async () => {
		const expression = new Affinirum("var i=0;var sum=0;while i<2 loop {var n:integer?;if i==0 then {n=7};sum+=(n?:0:integer);i+=1};sum");
		expect(await expression.evaluate() as bigint).toBe(7n);
	});
});
