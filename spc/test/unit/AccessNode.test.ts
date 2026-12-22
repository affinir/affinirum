import { Affinirum, Type, Value } from "../../../src/index.js";
import { Constant } from "../../../src/Constant.js";
import { CallFrame } from "../../../src/CallFrame.js";
import { ParserState } from "../../../src/ParserState.js";
import { CallNode } from "../../../src/node/CallNode.js";
import { ConstantNode } from "../../../src/node/ConstantNode.js";
import { AccessNode } from "../../../src/node/AccessNode.js";
import { funcAt, funcOptionalAt } from "../../../src/native/Composite.js";

const span = new ParserState("value").next().start();
const constant = (value: Value, type?: Type) => new ConstantNode(span, new Constant(value, type));

describe("Access node test", () => {
	it.each(["constructor", "__proto__"])("reads and writes the record field %s", (key) => {
		const value = Object.create(null) as Record<string, Value>;
		const node = new AccessNode(span, constant(value), constant(key), funcAt);
		node.compileAssignment(Type.Integer);
		const resolver = node.resolver(new CallFrame());
		expect(resolver?.get()).toBeUndefined();
		expect(resolver?.set(2n)).toBe(2n);
		expect(resolver?.get()).toBe(2n);
		expect(Object.hasOwn(value, key)).toBe(true);
		expect(Object.getPrototypeOf(value)).toBeNull();
	});

	it.each([2n, -3n])("rejects writing outside the array at index %s", (index) => {
		const node = new AccessNode(span, constant([10n, 20n]), constant(index), funcAt);
		node.compileAssignment(Type.Integer);
		expect(() => node.resolver(new CallFrame())?.set(30n)).toThrow(/array index is out of range/);
	});

	it.each<[Value, Value]>([
		[[1n], "0"],
		[{ a: 1n }, 0n],
		[1n, 0n],
	])("rejects an incompatible container or index for %s", (value, index) => {
		const node = new AccessNode(span, constant(value), constant(index), funcAt);
		expect(() => node.compile()).toThrow(/mismatch with expected type/);
	});

	it("rejects a receiver union containing a non-collection type", () => {
		expect(() => new Affinirum("x[0]", { variables: { x: Type.union(Type.Integer, Type.Array) } }))
			.toThrow(/mismatch with expected type/);
	});

	it.each<[string, Type]>([
		["x[0]", Type.OptionalArray],
		["x.key", Type.OptionalObject],
	])("rejects a nullable receiver in %s", (script, x) => {
		expect(() => new Affinirum(script, { variables: { x } }))
			.toThrow(/mismatch with expected type/);
	});

	it("returns undefined for optional access through a nullable receiver", () => {
		const type = Type.objectType(Type.Integer).toOptional();
		const source = new CallNode(span, constant(() => undefined, Type.functionType([[type, []]])), []);
		const node = new AccessNode(span, source, constant("key"), funcOptionalAt);
		expect(node.compile().evaluate(new CallFrame())).toBeUndefined();
		expect(node.type.equals(Type.OptionalInteger)).toBe(true);
	});

	it("infers the block result after an optional read from an array of never", async () => {
		const expression = new Affinirum("val items=([]:[...never]); items?[0]; false");
		expect(expression.type.equals(Type.Boolean)).toBe(true);
		expect(await expression.evaluate()).toBe(false);
	});

	it.each([
		"val scores:[...:integer]=[:];scores.alice",
		"val items:[...integer]=[];items[~>() { 0 }()]",
	])("rejects a missing entry of a required type in %s", async (script) => {
		const expression = new Affinirum(script);
		expect(expression.type.equals(Type.Integer)).toBe(true);
		await expect(expression.evaluate()).rejects.toThrow(/indexed value mismatch/);
	});

	it.each([
		"val items:[...integer]=[];items?[~>() { 0 }()]",
		"val entry:['count':integer?]=[:];entry.count",
	])("allows a missing entry when the result is optional in %s", async (script) => {
		const expression = new Affinirum(script);
		expect(expression.type.equals(Type.OptionalInteger)).toBe(true);
		expect(await expression.evaluate()).toBeUndefined();
	});

	it("checks indexed reads against the expected result type", () => {
		const source = new CallNode(span, constant(() => [1n], Type.functionType([[Type.arrayType(Type.Integer), []]])), []);
		const node = new AccessNode(span, source, constant(0n), funcAt);
		expect(() => node.compile(Type.String)).toThrow(/mismatch with expected type string/);
		expect(node.type.equals(Type.Integer)).toBe(true);
	});

	it("accepts a string key when the container type is unknown", () => {
		const subnode = new CallNode(span, constant(() => ({ a: 1n }), Type.functionType([[Type.Any, []]])), []);
		const node = new AccessNode(span, subnode, constant("a"), funcAt);
		node.compile();
		expect(node.evaluate(new CallFrame())).toBe(1n);
	});
});
