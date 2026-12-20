import { Affinirum, Type } from "../../src/index.js";

describe("Object type inference test", () => {
	const union = Type.union(
		Type.objectType([["a", Type.Integer], ["b", Type.String]]),
		Type.objectType([["a", Type.String], ["b", Type.Integer]]),
	);

	it("infers input types from known object properties", async () => {
		const type = Type.objectType([["count", Type.Integer]]);
		const expression = new Affinirum("['count':value]", { type });
		expect(expression.variables().value.equals(Type.Integer)).toBe(true);
		expect(expression.type.equals(type)).toBe(true);
		expect(await expression.evaluate({ value: 1n })).toEqual({ count: 1n });
		await expect(expression.evaluate({ value: "text" })).rejects
			.toThrow(/unexpected type string for variable value of type integer/);
	});

	it.each<[string, Record<string, bigint | string>]>([
		["['a':1,'b':value]", { a: 1n, b: "text" }],
		["['a':value,'b':1]", { a: "text", b: 1n }],
	])("narrows object union alternatives using known properties in %s", async (script, expected) => {
		const expression = new Affinirum(script, { type: union });
		expect(expression.variables().value.equals(Type.String)).toBe(true);
		expect(await expression.evaluate({ value: "text" })).toEqual(expected);
	});

	it("leaves conflicting property constraints unknown when the object union is unresolved", async () => {
		const expression = new Affinirum("['a':x,'b':y]", { type: union });
		expect(expression.variables().x.isAny).toBe(true);
		expect(expression.variables().y.isAny).toBe(true);
		expect(await expression.evaluate({ x: 1n, y: "text" })).toEqual({ a: 1n, b: "text" });
	});

	it("checks computed object keys using earlier declarations", async () => {
		expect(() => new Affinirum("val f=func():integer { 1}; ['init':f,f():0]"))
			.toThrow(/type integer mismatch with expected type string/);
		const expression = new Affinirum("val f=func():string { 'a'}; ['init':f,f():0]");
		expect(await expression.evaluate()).toHaveProperty("a", 0n);
	});

	it("permits unconstrained named properties", async () => {
		const expression = new Affinirum("['a':1,'b':'text']", {
			type: Type.objectType([["a", Type.Integer]]),
		});
		expect(await expression.evaluate()).toEqual({ a: 1n, b: "text" });
	});

	it("allows a computed key alongside a required named field", async () => {
		const type = Type.objectType([["a", Type.Integer]]);
		const expression = new Affinirum("['a':1,(key):value]", { type });
		expect(expression.type.equals(type)).toBe(true);
		expect(expression.variables().value.isAny).toBe(true);
		expect(await expression.evaluate({ key: "b", value: "text" })).toEqual({ a: 1n, b: "text" });
		await expect(expression.evaluate({ key: "a", value: "text" })).rejects
			.toThrow(/object value mismatch with expected type/);
		expect(await new Affinirum("[(key):'text','a':1]", { type }).evaluate({ key: "a" }))
			.toEqual({ a: 1n });
	});

	it("propagates expected types through nested object properties", async () => {
		const type = Type.objectType([["child", Type.objectType([["a", Type.Integer]])]]);
		const expression = new Affinirum("['child':['a':value]]", { type });
		expect(expression.variables().value.equals(Type.Integer)).toBe(true);
		expect(await expression.evaluate({ value: 3n })).toEqual({ child: { a: 3n } });
	});

	it("keeps the compiled property type when a broader result type accepts it", () => {
		const expression = new Affinirum("['a':1]", { type: Type.objectType([["a", Type.Number]]) });
		expect(expression.type.equals(Type.objectType([["a", Type.Integer]]))).toBe(true);
	});

	it("rejects a bare object expression where a named field is required", () => {
		const type = Type.objectType([["a", Type.Integer]]);
		expect(() => new Affinirum("var value:[:]=[(key):1]", { type }))
			.toThrow(/mismatch with expected type/);
	});

	it("requires a known named field in a loop result", () => {
		const type = Type.union(Type.Null, Type.objectType([["a", Type.Integer]]));
		expect(() => new Affinirum("var n=0;while n<1 loop {n=1;[(key):1]}", { type }))
			.toThrow(/mismatch with expected type/);
	});

	it("requires known named fields in nested records", () => {
		const type = Type.objectType([["child", Type.objectType([["a", Type.Integer]])]]);
		expect(() => new Affinirum("['child':[(key):1]]", { type })).toThrow(/mismatch with expected type/);
	});

	it("checks named properties in an overloaded call", async () => {
		const type = Type.objectType([["a", Type.Integer]]);
		const overloads = Type.functionType([[Type.Integer, [type]], [Type.String, [Type.Integer]]]);
		expect(() => new Affinirum("f([(key):1])", { variables: { f: overloads } })).toThrow(/mismatch with expected type/);
		const expression = new Affinirum("f(['a':1,(key):'text'])", { variables: { f: overloads } });
		expect(await expression.evaluate({ key: "b", f: () => 1n })).toBe(1n);
	});

	it("preserves variadic calls used as object property values", async () => {
		const expression = new Affinirum(
			"val collect=func(items:...integer):[...integer] { items};['a':collect(1,value,3)]",
			{ type: Type.objectType([["a", Type.arrayType(Type.Integer)]]) },
		);
		expect(expression.variables().value.equals(Type.Integer)).toBe(true);
		expect(await expression.evaluate({ value: 2n })).toEqual({ a: [1n, 2n, 3n] });
	});
});

describe("Uniform object compilation test", () => {
	const type = Type.objectType(Type.Integer);

	it.each<[string, Type, Record<string, bigint | string>]>([
		["[...key:1]", Type.Integer, { a: 1n }],
		["[...'fixed':'text',key:1]", Type.union(Type.String, Type.Integer), { fixed: "text", a: 1n }],
	])("infers all uniform value types in %s", async (source, valueType, expected) => {
		const expression = new Affinirum(source);
		expect(expression.type.equals(Type.objectType(valueType))).toBe(true);
		expect(await expression.evaluate({ key: "a" })).toEqual(expected);
	});

	it.each<[string, Record<string, bigint>]>([
		["[:]", {}],
		["['a':1,'b':2]", { a: 1n, b: 2n }],
		["['':3]", { "": 3n }],
	])("accepts uniform object arguments in %s", async (script, expected) => {
		const expression = new Affinirum(`(func(a:[...:integer]):[...:integer] { a})(${script})`);
		expect(await expression.evaluate()).toEqual(expected);
	});

	it.each([
		"(func(a:[...:integer]):float { 1.0})(['a':1,'b':2.0])",
		"(func(a:[...:integer?]):float { 1.0})(['a':'bad'])",
	])("rejects incompatible uniform object arguments in %s", (script) => {
		expect(() => new Affinirum(script)).toThrow(/mismatch with expected type/);
	});

	it.each(["['a':value]", "[(key):value]"])("infers uniform values in %s", async (script) => {
		const expression = new Affinirum(script, { type });
		expect(expression.variables().value.equals(Type.Integer)).toBe(true);
		expect(await expression.evaluate({ key: "a", value: 1n })).toEqual({ a: 1n });
		await expect(expression.evaluate({ key: "a", value: "bad" })).rejects
			.toThrow(/unexpected type string for variable value of type integer/);
	});

	it("checks computed entries against a uniform parameter", () => {
		const script = "[(key):'bad']";
		expect(() => new Affinirum(`(func(a:[...:integer]):[...:integer] { a})(${script})`))
			.toThrow(/mismatch with expected type integer/);
	});

	it("rejects incompatible uniform values before dynamic overwrites", () => {
		expect(() => new Affinirum("['a':'ignored',(key):1]", { type }))
			.toThrow(/mismatch with expected type/);
	});

	it("infers uniform constraints for dynamic entries followed by named entries", async () => {
		const expression = new Affinirum("[(key):value,'a':1]", { type });
		expect(expression.variables().value.equals(Type.Integer)).toBe(true);
		expect(await expression.evaluate({ key: "a", value: 2n })).toEqual({ a: 1n });
		expect(await expression.evaluate({ key: "b", value: 2n })).toEqual({ a: 1n, b: 2n });
		await expect(expression.evaluate({ key: "a", value: "bad" })).rejects
			.toThrow(/unexpected type string for variable value of type integer/);
	});

	it("propagates nested uniform constraints", async () => {
		const expression = new Affinirum("['child':['a':value]]", {
			type: Type.objectType(type),
		});
		expect(expression.variables().value.equals(Type.Integer)).toBe(true);
		expect(await expression.evaluate({ value: 3n })).toEqual({ child: { a: 3n } });
		expect(() => new Affinirum("['child':['a':'bad']]", {
			type: Type.objectType(type),
		})).toThrow(/mismatch with expected type/);
	});

	it("narrows uniform union alternatives using known values", async () => {
		const expression = new Affinirum("['a':1,'b':value]", {
			type: Type.union(
				Type.objectType(Type.Number),
				Type.objectType(Type.String),
			),
		});
		expect(expression.variables().value.equals(Type.Number)).toBe(true);
		expect(await expression.evaluate({ value: 2.5 })).toEqual({ a: 1n, b: 2.5 });
	});

	it("uses uniform constraints when compiling casts", async () => {
		expect(() => new Affinirum("(['a':'bad']:[...:integer])")).toThrow(/cannot cast type/);
		const expression = new Affinirum("(value:[...:string])", { variables: { value: type } });
		expect(await expression.evaluate({ value: {} })).toEqual({});
		await expect(expression.evaluate({ value: { a: 1n } })).rejects.toThrow(/cannot cast value/);
	});
});
