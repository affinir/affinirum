import { Affinirum, Type, Value } from "../../src/index.js";

describe("Cast test", () => {
	it.each([
		["(@2025-01-01:timestamp)", "2025-01-01T00:00:00.000Z"],
		["(@2025-01-01 : timestamp)", "2025-01-01T00:00:00.000Z"],
		["(@2025-01-01 12:34:56Z : timestamp)", "2025-01-01T12:34:56.000Z"],
	])("casts the timestamp literal in %s", async (source, expected) => {
		expect(await new Affinirum(source).evaluate()).toEqual(new Date(expected));
	});

	it.each(["boolean", "any"])("keeps Boolean operators outside a cast to %s", async (type) => {
		const expression = new Affinirum(`(value:${type}) & flag`);
		expect(await expression.evaluate({ value: true, flag: true })).toBe(true);
		expect(await expression.evaluate({ value: true, flag: false })).toBe(false);
		expect(await expression.evaluate({ value: false, flag: true })).toBe(false);
		const disjunction = new Affinirum(`(value:${type}) | flag`);
		expect(await disjunction.evaluate({ value: false, flag: false })).toBe(false);
		expect(await disjunction.evaluate({ value: false, flag: true })).toBe(true);
		expect(await disjunction.evaluate({ value: true, flag: false })).toBe(true);
	});

	it("checks a union inside the cast parentheses", async () => {
		const expression = new Affinirum("(value:integer|string)", { variables: { value: Type.Any } });
		expect(expression.type.equals(Type.union(Type.Integer, Type.String))).toBe(true);
		expect(await expression.evaluate({ value: 1n })).toBe(1n);
		expect(await expression.evaluate({ value: "one" })).toBe("one");
		await expect(expression.evaluate({ value: true })).rejects.toThrow(/cannot cast value/);
	});

	it("casts the complete enclosed expression", async () => {
		const expression = new Affinirum("(a+b:integer)", { variables: { a: Type.Number, b: Type.Number } });
		expect(await expression.evaluate({ a: 1n, b: 2n })).toBe(3n);
		await expect(expression.evaluate({ a: 1, b: 2n })).rejects.toThrow(/cannot cast value/);
	});

	it("distinguishes a cast key from an object separator and a grouped value", async () => {
		const expression = new Affinirum("val key='answer';[(key:string):(1+2)]");
		expect(await expression.evaluate()).toEqual({ answer: 3n });
	});

	it("calls a cast function with a cast argument", async () => {
		const expression = new Affinirum("(callback:f(integer):{integer})((value:integer))", {
			variables: { callback: Type.Any, value: Type.Any },
		});
		expect(await expression.evaluate({ callback: (value: bigint) => value + 1n, value: 2n })).toBe(3n);
	});

	it.each([
		"val p=proc(x:integer):boolean { false }; [1,2].Filter((p:f:{}))",
		"val p=proc():integer { 1 }; (p:f():{integer})",
		"val p=proc() { 1 }; (p:f:{}?)",
		"val p=proc() { 1 }; (p:f:{}|integer)",
		"val p=if flag then proc() { 1 } else func() { 2 }; (p:f:{})",
	])("rejects a cast that hides a procedure in %s", (script) => {
		expect(() => new Affinirum(script)).toThrow(/cannot cast type/);
	});

	it.each(["p:{}", "p:{}|f:{}"])("allows a synchronous function to be cast to %s", async (target) => {
		const expression = new Affinirum(`val f=func() { 1 }; (f:${target})()`);
		expect(expression.asynchronous).toBe(true);
		expect(await expression.evaluate()).toBe(1n);
	});

	it("allows a procedure to be cast to any", () => {
		const expression = new Affinirum("val p=proc() { 1 }; (p:any)");
		expect(expression.type.isAny).toBe(true);
	});

	it("allows narrowing a union containing a procedure to an integer", async () => {
		const expression = new Affinirum("(value:integer)", {
			variables: { value: Type.union(Type.AsynchronousFunction, Type.Integer) },
		});
		expect(await expression.evaluate({ value: 1n })).toBe(1n);
		await expect(expression.evaluate({ value: () => Promise.resolve(1n) })).rejects.toThrow(/cannot cast value/);
	});

	it.each([
		"(=>1:integer)",
		"val f=func() { (->1:integer)};f()",
		"while true loop {(exit:integer)}",
		"({=>1;2}:integer)",
		"(if true then {=>1}else{2}:integer)",
	])("rejects a cast operand that cannot produce a value in %s", (source) => {
		expect(() => new Affinirum(source)).toThrow("cast operand must produce a value");
	});

	it("permits a cast operand that returns on only one branch", async () => {
		const expression = new Affinirum("(if stop then {=>7}else{value}:integer)", {
			variables: { stop: Type.Boolean, value: Type.Any },
		});
		expect(await expression.evaluate({ stop: true, value: "unused" })).toBe(7n);
		expect(await expression.evaluate({ stop: false, value: 2n })).toBe(2n);
		await expect(expression.evaluate({ stop: false, value: "two" })).rejects.toThrow(/cannot cast value/);
	});

	it("checks a cast before an early function return", async () => {
		const expression = new Affinirum("val f=func(item:any):integer { ->(item:integer)};f(value)");
		expect(await expression.evaluate({ value: 2n })).toBe(2n);
		await expect(expression.evaluate({ value: "two" })).rejects.toThrow(/cannot cast value/);
	});

	it("requires a closing parenthesis after the cast type", () => {
		expect(() => new Affinirum("(value:integer")).toThrow(/missing closing parentheses/);
	});

	it.each<[string, string]>([
		["[...never]", "([]:[...never])"],
		["[...:never]", "([:]:[...:never])"],
	])("gives %s the same type and empty value as its cast", async (literal, cast) => {
		const expression = new Affinirum(literal);
		const equivalent = new Affinirum(cast);
		expect(expression.type.equals(equivalent.type)).toBe(true);
		expect(expression.type.toString()).toBe(literal);
		expect(await expression.evaluate()).toEqual(await equivalent.evaluate());
	});

	it.each([
		"[never]",
		"[...never,1]",
		"[...:never,1]",
		"[1,...never]",
		"[...:never|string]",
		"[...:1]",
	])("rejects malformed exact-empty literal %s", (source) => {
		expect(() => new Affinirum(source)).toThrow();
	});

	it.each<[string, string, string, Value]>([
		["[...never]", "[]", "[1]", []],
		["[...:never]", "{}", "{\"a\":1}", {}],
		["[...:string]", "{\"a\":\"text\"}", "{\"a\":1}", { a: "text" }],
		["[...float]", "[1,2]", "[1,\"two\"]", [1, 2]],
	])("checks runtime collection values against %s", async (type, valid, invalid, expected) => {
		const expression = new Affinirum(`(JSON.Parse(value):${type})`);
		expect(await expression.evaluate({ value: valid })).toEqual(expected);
		await expect(expression.evaluate({ value: invalid })).rejects.toThrow(/cannot cast/);
	});

	it("checks tuple prefixes and permits additional values", async () => {
		const expression = new Affinirum("(JSON.Parse(value):[float,string])");
		expect(await expression.evaluate({ value: "[1,\"two\",true]" }))
			.toEqual([1, "two", true]);
		await expect(expression.evaluate({ value: "[1]" })).rejects
			.toThrow(/cannot cast/);
		await expect(expression.evaluate({ value: "[1,false]" })).rejects
			.toThrow(/cannot cast/);
		expect(await new Affinirum("(JSON.Parse(value):[float,string?])").evaluate({ value: "[1]" }))
			.toEqual([1]);
	});

	it("checks required, optional, additional, and nested object properties", async () => {
		const expression = new Affinirum("(JSON.Parse(value):[\"items\":[...float],\"label\":string?])");
		expect(await expression.evaluate({ value: "{\"items\":[1,2],\"extra\":true}" }))
			.toEqual({ items: [1, 2], extra: true });
		await expect(expression.evaluate({ value: "{\"label\":\"missing items\"}" })).rejects
			.toThrow(/cannot cast/);
		await expect(expression.evaluate({ value: "{\"items\":[1,\"two\"]}" })).rejects
			.toThrow(/cannot cast/);
	});
});
