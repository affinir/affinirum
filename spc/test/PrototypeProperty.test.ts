import { Affinirum, Type, Value } from "../../src/index.js";
import { constants } from "../../src/dictionary/Constants.js";

type ObjectValue = Record<string, Value>;

describe("Prototype property test", () => {
	it("parses JSON records with null prototypes at every depth", async () => {
		const expression = new Affinirum("JSON.Parse(source)");
		const result = await expression.evaluate({ source: "{\"__proto__\":[{\"value\":1}]}" }) as ObjectValue;
		const nested = (result["__proto__"] as ObjectValue[])[0];
		expect(Object.getPrototypeOf(result)).toBeNull();
		expect(Object.getPrototypeOf(nested)).toBeNull();
		expect(nested.value).toBe(1);
	});

	it("creates object values with null prototypes and preserves special own keys", async () => {
		const expression = new Affinirum("[\"__proto__\":[\"polluted\":true], \"constructor\":2, \"prototype\":3]");
		const result = await expression.evaluate({}) as ObjectValue;
		expect(Object.getPrototypeOf(result)).toBeNull();
		expect(Object.hasOwn(result, "__proto__")).toBe(true);
		expect(Object.hasOwn(result, "constructor")).toBe(true);
		expect(Object.hasOwn(result, "prototype")).toBe(true);
		expect((result["__proto__"] as ObjectValue).polluted).toBe(true);
		expect(result.polluted).toBeUndefined();
		expect(result["constructor"] as bigint).toBe(2n);
		expect(result["prototype"] as bigint).toBe(3n);
		expect(expression.type.equals(Type.objectType([
			["__proto__", Type.objectType([["polluted", Type.Boolean]])],
			["constructor", Type.Integer],
			["prototype", Type.Integer],
		]))).toBe(true);
	});

	it("safely creates a dynamically named prototype property", async () => {
		const expression = new Affinirum("[key:value]");
		const result = await expression.evaluate({ key: "__proto__", value: { polluted: true } }) as ObjectValue;
		expect(Object.getPrototypeOf(result)).toBeNull();
		expect(Object.hasOwn(result, "__proto__")).toBe(true);
		expect((result["__proto__"] as ObjectValue).polluted).toBe(true);
		expect(result.polluted).toBeUndefined();
	});

	it("safely merges objects containing prototype property names", async () => {
		const source = JSON.parse("{\"__proto__\":{\"polluted\":true},\"constructor\":2,\"prototype\":3}") as ObjectValue;
		const result = await new Affinirum("Object.Merge(source)").evaluate({ source }) as ObjectValue;
		expect(Object.getPrototypeOf(result)).toBeNull();
		expect(Object.hasOwn(result, "__proto__")).toBe(true);
		expect((result["__proto__"] as ObjectValue).polluted).toBe(true);
		expect(result.polluted).toBeUndefined();
		expect(result["constructor"] as number).toBe(2);
		expect(result["prototype"] as number).toBe(3);
	});

	it("safely composes objects containing prototype property names", async () => {
		const expression = new Affinirum("keys.Compose(func(acc:[:], key:string):string { key})");
		const result = await expression.evaluate({ keys: ["__proto__", "constructor", "prototype"] }) as ObjectValue;
		expect(Object.getPrototypeOf(result)).toBeNull();
		expect(result["__proto__"] as string).toBe("__proto__");
		expect(result["constructor"] as string).toBe("constructor");
		expect(result["prototype"] as string).toBe("prototype");
	});

	it("does not resolve properties inherited from input object prototypes", async () => {
		const value = Object.create({ inherited: 42 });
		expect(await new Affinirum("value.inherited").evaluate({ value })).toBeUndefined();
		expect(await new Affinirum("value.__proto__").evaluate({ value })).toBeUndefined();
		expect(await new Affinirum("value.constructor").evaluate({ value })).toBeUndefined();
		expect(await new Affinirum("value.prototype").evaluate({ value })).toBeUndefined();
	});

	it("allows special property names when they are own properties", async () => {
		const value = JSON.parse("{\"__proto__\":{\"polluted\":true},\"constructor\":2,\"prototype\":3}") as ObjectValue;
		expect(await new Affinirum("value.__proto__.polluted").evaluate({ value }) as boolean).toBe(true);
		expect(await new Affinirum("value.constructor").evaluate({ value }) as number).toBe(2);
		expect(await new Affinirum("value.prototype").evaluate({ value }) as number).toBe(3);
	});

	it("does not expose the JavaScript Function constructor through parsed objects", async () => {
		expect(() => new Affinirum("val a = JSON.Parse(\"{}\"); a.constructor"))
			.toThrow(/mismatch with expected type/);
		const castPropertyExpression = new Affinirum("(JSON.Parse(\"{}\"):[:]).constructor");
		expect(await castPropertyExpression.evaluate({})).toBeUndefined();
		const constructorExpression = new Affinirum("(JSON.Parse(\"{}\"):[:]).constructor(\"return 7\")()");
		await expect(constructorExpression.evaluate()).rejects.toThrow(/function expected not null/);
	});

	it("supports prototype property names as variables without altering record prototypes", async () => {
		for (const name of ["__proto__", "constructor", "prototype"]) {
			const expression = new Affinirum(name);
			const variables = expression.variables();
			const values = { [name]: 5n };
			expect(Object.getPrototypeOf(variables)).toBeNull();
			expect(Object.hasOwn(variables, name)).toBe(true);
			expect(await expression.evaluate(values) as bigint).toBe(5n);
		}
	});

	it("ignores inherited variable type declarations", () => {
		const variables = Object.create({ inherited: Type.Integer }) as Record<string, Type>;
		expect(() => new Affinirum("inherited", { strict: true, variables })).toThrow(/undefined variable inherited/);
	});

	it("accepts own prototype property names as strict variable declarations", async () => {
		const variables = Object.create(null) as Record<string, Type>;
		variables["__proto__"] = Type.Integer;
		variables["constructor"] = Type.Integer;
		variables["prototype"] = Type.Integer;
		const expression = new Affinirum("__proto__ + constructor + prototype", { strict: true, variables });
		const values = { ["__proto__"]: 1n, ["constructor"]: 2n, ["prototype"]: 3n };
		expect(await expression.evaluate(values) as bigint).toBe(6n);
	});

	it.each(constants)("stores the %s constant namespace in a null-prototype record", (name, constants) => {
		expect(Object.getPrototypeOf(constants)).toBeNull();
		expect(() => new Affinirum(`${name}.constructor`)).toThrow(/unknown constant constructor/);
	});
});
