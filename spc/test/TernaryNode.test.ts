import { Affinirum, Type } from "../../src/index.js";

describe("Ternary node test", () => {
	it("infers a boolean condition and rejects an optional boolean", () => {
		const script = "if condition then {1}else{2}";
		expect(new Affinirum(script).variables().condition.equals(Type.Boolean)).toBe(true);
		expect(() => new Affinirum(script, { variables: { condition: Type.OptionalBoolean } }))
			.toThrow(/mismatch with expected type boolean/);
	});

	it("requires then before either form of the true branch", () => {
		for (const source of ["if true 1", "if true { 1 }"]) {
			expect(() => new Affinirum(source)).toThrow(/expected 'then' after if condition/);
		}
	});

	it("includes a following operator in the else expression unless the conditional is grouped", async () => {
		const expression = new Affinirum("if condition then { 1 } else { 2 } + 3");
		expect(await expression.evaluate({ condition: true })).toBe(1n);
		expect(await expression.evaluate({ condition: false })).toBe(5n);
		expect(await new Affinirum("(if true then 1 else 2) + 3").evaluate()).toBe(4n);
	});

	it("binds an unbraced else to the nearest if", async () => {
		const expression = new Affinirum("if outer then if inner then 1 else 2");
		expect(await expression.evaluate({ outer: true, inner: false })).toBe(2n);
		expect(await expression.evaluate({ outer: false, inner: true })).toBeUndefined();
	});

	it.each<[string, string, bigint | string, bigint | string]>([
		["x='two'", "x=(x:integer)-1", "two", 1n],
		["x=(x:integer)-1", "x='two'", 1n, "two"],
	])("compiles branches independently for %s and %s", async (thenBranch, elseBranch, thenValue, elseValue) => {
		const expression = new Affinirum(`var x:integer|string=2;if condition then {${thenBranch}}else{${elseBranch}};x`, {
			variables: { condition: Type.Boolean },
		});
		expect(expression.type.equals(Type.union(Type.Integer, Type.String))).toBe(true);
		expect(await expression.evaluate({ condition: true })).toBe(thenValue);
		expect(await expression.evaluate({ condition: false })).toBe(elseValue);
	});

	it("retains the incoming type when the else branch is omitted", async () => {
		const expression = new Affinirum("var x:integer|string=1;if condition then {x='two'};x", {
			variables: { condition: Type.Boolean },
		});
		expect(expression.type.equals(Type.union(Type.Integer, Type.String))).toBe(true);
		expect(await expression.evaluate({ condition: true })).toBe("two");
		expect(await expression.evaluate({ condition: false })).toBe(1n);
	});

	it("keeps a local without an initializer unknown across branch assignments", async () => {
		const expression = new Affinirum("var x;if condition then {x='two';x=2}else{x=3};x", {
			variables: { condition: Type.Boolean },
		});
		expect(expression.type.isAny).toBe(true);
		expect(await expression.evaluate({ condition: true })).toBe(2n);
		expect(await expression.evaluate({ condition: false })).toBe(3n);
	});

	it("combines implicit input types from both branches", async () => {
		const expression = new Affinirum("if condition then {value-1}else{value.Length}", {
			type: Type.Number,
			variables: { condition: Type.Boolean },
		});
		expect(expression.type.equals(Type.Number)).toBe(true);
		expect(expression.variables().value.equals(Type.union(Type.Number, Type.OptionalIterable))).toBe(true);
		expect(await expression.evaluate({ condition: true, value: 3n })).toBe(2n);
		expect(await expression.evaluate({ condition: false, value: "two" })).toBe(3n);
	});

	it("retains a declared union across nested branches", async () => {
		const expression = new Affinirum("var x:integer|string=1;{if outer then {if inner then {x='two'}else{x=2}}else{x=(x:integer)-1}};x", {
			variables: { outer: Type.Boolean, inner: Type.Boolean },
		});
		expect(expression.type.equals(Type.union(Type.Integer, Type.String))).toBe(true);
		expect(await expression.evaluate({ outer: true, inner: true })).toBe("two");
		expect(await expression.evaluate({ outer: true, inner: false })).toBe(2n);
		expect(await expression.evaluate({ outer: false, inner: true })).toBe(0n);
	});

	it("preserves declared parameter types across branch assignments", async () => {
		const expression = new Affinirum("func(x:integer|string,condition:boolean):(integer|string) { x=2;if condition then {x='two'}else{x=(x:integer)-1};x}");
		const type = Type.union(Type.Integer, Type.String);
		expect(expression.type.equals(Type.functionType([[type, [type, Type.Boolean]]]))).toBe(true);
		const func = await expression.evaluate() as (value: bigint | string, condition: boolean) => bigint | string;
		expect(func("one", true)).toBe("two");
		expect(func(0n, false)).toBe(1n);
	});

	it("preserves the compiled result type after later assignments", async () => {
		const expression = new Affinirum("var x:integer|string=1;val result=if condition then {x=2}else{x='two'};x=3;result", {
			variables: { condition: Type.Boolean },
		});
		expect(expression.type.equals(Type.union(Type.Integer, Type.String))).toBe(true);
		expect(await expression.evaluate({ condition: true })).toBe(2n);
		expect(await expression.evaluate({ condition: false })).toBe("two");
	});

	it("uses current branch types when selecting an overload before compilation", async () => {
		const type = Type.functionType([
			[Type.Integer, [Type.Integer]],
			[Type.String, [Type.arrayType(Type.String)], { variadic: true }],
		]);
		const expression = new Affinirum("var x='kept';f(if condition then {x}else{x})", {
			variables: { f: type, condition: Type.Boolean },
		});
		const identity = (value: string) => value;
		expect(expression.type.equals(Type.String)).toBe(true);
		expect(await expression.evaluate({ f: identity, condition: true })).toBe("kept");
		expect(await expression.evaluate({ f: identity, condition: false })).toBe("kept");
	});


	it.each([
		"if true then {value-1}else{value.Length}",
		"if false then {value.Length}else{value-1}",
	])("includes input uses from the discarded branch in %s", async (script) => {
		const expression = new Affinirum(script);
		expect(expression.variables().value.equals(Type.union(Type.Number, Type.OptionalIterable))).toBe(true);
		expect(await expression.evaluate({ value: 2n })).toBe(1n);
	});

	it("widens an implicit input used as a callable in another branch", async () => {
		const expression = new Affinirum("if condition then {value-1}else{value()}", {
			variables: { condition: Type.Boolean },
		});
		expect(expression.variables().value.equals(Type.union(Type.Number, Type.SynchronousFunction))).toBe(true);
		expect(await expression.evaluate({ condition: true, value: 3n })).toBe(2n);
		expect(await expression.evaluate({ condition: false, value: () => 9n })).toBe(9n);
	});
});
