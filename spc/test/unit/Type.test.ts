import { Type } from "../../../src/index.js";

describe("Type equality test", () => {
	it("compares array atoms structurally and positionally", () => {
		const type = Type.arrayType([Type.Integer, Type.String]);
		expect(type.equals(Type.arrayType([Type.Integer, Type.String]))).toBe(true);
		expect(type.equals(Type.arrayType([Type.String, Type.Integer]))).toBe(false);
		expect(type.equals(Type.arrayType([Type.Integer]))).toBe(false);
	});

	it("compares object atoms independently of property order", () => {
		const type = Type.objectType([["a", Type.Integer], ["b", Type.String]]);
		expect(type.equals(Type.objectType([["b", Type.String], ["a", Type.Integer]]))).toBe(true);
		expect(type.equals(Type.objectType([["a", Type.Integer]]))).toBe(false);
		expect(type.equals(Type.objectType([["a", Type.String], ["b", Type.String]]))).toBe(false);
	});

	it("compares function atoms including return, arguments, and variadicity", () => {
		const strings = Type.arrayType(Type.String);
		const booleans = Type.arrayType(Type.Boolean);
		const type = Type.functionType([[Type.Float, [Type.Integer, strings], { variadic: true }]]);
		expect(type.equals(Type.functionType([[Type.Float, [Type.Integer, strings], { variadic: true }]]))).toBe(true);
		expect(type.equals(Type.functionType([[Type.Integer, [Type.Integer, strings], { variadic: true }]]))).toBe(false);
		expect(type.equals(Type.functionType([[Type.Float, [Type.Integer, booleans], { variadic: true }]]))).toBe(false);
		expect(type.equals(Type.functionType([[Type.Float, [Type.Integer, strings]]]))).toBe(false);
	});

	it("distinguishes asynchronous and volatile functions with the same parameters and return type", () => {
		const sync = Type.functionType([[Type.Integer, []]]);
		const asynchronous = Type.functionType([[Type.Integer, [], { asynchronous: true }]]);
		const volatile = Type.functionType([[Type.Integer, [], { volatile: true }]]);
		const union = Type.union(sync, asynchronous, volatile);

		expect(sync.isAsynchronousFunction).toBe(false);
		expect(sync.isVolatileFunction).toBe(false);
		expect(asynchronous.isVolatileFunction).toBe(false);
		expect(volatile.isAsynchronousFunction).toBe(false);
		expect(volatile.accepts(sync)).toBe(true);
		expect(sync.accepts(volatile)).toBe(true);
		expect(union.functionAtoms()).toHaveLength(3);
		expect(union.isAsynchronousFunction).toBe(true);
		expect(union.isVolatileFunction).toBe(true);
	});

	it("keeps distinct asynchronous markers when removing duplicate signatures", () => {
		const type = Type.functionType([
			[Type.Integer, []],
			[Type.Integer, [], { asynchronous: true }],
			[Type.Integer, [], { asynchronous: true }],
		]);

		expect(type.toString()).toBe("->():integer{}&~>():integer{}");
		expect(type.isAsynchronousFunction).toBe(true);
	});

	it("keeps signatures that differ only in volatility when removing duplicates", () => {
		const type = Type.functionType([
			[Type.Integer, []],
			[Type.Integer, [], { volatile: true }],
			[Type.Integer, [], { volatile: true }],
		]);

		expect(type.functionSignatures().map(([, , options]) => options?.volatile)).toEqual([false, true]);
		expect(type.isVolatileFunction).toBe(true);
		expect(Type.functionType(type.functionSignatures()).equals(type)).toBe(true);
	});

	it("preserves each signature's options for optional calls", () => {
		const type = Type.functionType([
			[Type.Integer, [Type.Integer]],
			[Type.String, [Type.arrayType(Type.String)], { asynchronous: true, variadic: true, volatile: true }],
		]);
		const optional = type.optionalFirstParameter();

		expect(optional.isAsynchronousFunction).toBe(true);
		expect(optional.isVolatileFunction).toBe(true);
		expect(optional.functionSignatures().map(([, , options]) => options)).toEqual([
			{ asynchronous: false, variadic: false, volatile: false },
			{ asynchronous: true, variadic: true, volatile: true },
		]);
		expect(Type.functionType(type.functionSignatures()).equals(type)).toBe(true);
	});

	it("compares union members independently of order", () => {
		expect(Type.union(Type.Float, Type.Integer).equals(Type.union(Type.Integer, Type.Float))).toBe(true);
	});
});

describe("Type acceptance test", () => {
	it("accepts missing optional and unknown object properties", () => {
		const source = Type.objectType([
			["items", Type.arrayType(Type.Integer)],
		]);
		expect(Type.objectType([
			["items", Type.arrayType(Type.Integer)],
			["label", Type.OptionalString],
		]).accepts(source)).toBe(true);
		expect(Type.objectType([
			["items", Type.arrayType(Type.Integer)],
			["label", Type.Any],
		]).accepts(source)).toBe(true);
	});

	it("accepts omitted optional tuple items", () => {
		const source = Type.arrayType([Type.Integer, Type.String]);
		expect(Type.arrayType([
			Type.Integer,
			Type.String,
			Type.OptionalBoolean,
		]).accepts(source)).toBe(true);
		expect(Type.arrayType([
			Type.Integer,
			Type.String,
			Type.Boolean,
		]).accepts(source)).toBe(false);
	});

	it("rejects missing required object properties", () => {
		const source = Type.objectType([
			["items", Type.arrayType(Type.Integer)],
		]);
		expect(Type.objectType([
			["items", Type.arrayType(Type.Integer)],
			["label", Type.String],
		]).accepts(source)).toBe(false);
	});
});

describe("Type intersect test", () => {
	it("treats Never as disjoint from Unknown in either order", () => {
		expect(Type.Never.intersects(Type.Any)).toBe(false);
		expect(Type.Any.intersects(Type.Never)).toBe(false);
	});

	it("recognizes overlapping primitive unions", () => {
		expect(Type.Number.intersects(Type.Integer)).toBe(true);
		expect(Type.Integer.intersects(Type.Null)).toBe(false);
		expect(
			Type.union(Type.Integer, Type.String).intersects(
				Type.union(Type.String, Type.Boolean),
			)
		).toBe(true);
	});

	it("checks overlap directly against an atom", () => {
		const [atom] = Type.objectType([["value", Type.Integer]]).objectAtoms();
		expect(Type.objectType([["value", Type.Number]]).intersects(atom)).toBe(true);
		expect(Type.objectType([["value", Type.String]]).intersects(atom)).toBe(false);
		expect(Type.Any.intersects(atom)).toBe(true);
		expect(Type.Never.intersects(atom)).toBe(false);
	});

	it("recognizes partially overlapping array element unions", () => {
		const left = Type.arrayType(Type.union(Type.Integer, Type.String));
		const right = Type.arrayType(Type.union(Type.String, Type.Boolean));
		expect(left.intersects(right)).toBe(true);
		expect(right.intersects(left)).toBe(true);
		expect(left.intersects(Type.arrayType(Type.Boolean))).toBe(true); // Both can be empty.
	});

	it("recognizes overlapping tuple constraints", () => {
		const type = Type.arrayType([Type.Integer, Type.String]);
		expect(type.intersects(Type.arrayType([Type.Number, Type.String, Type.Boolean]))).toBe(true);
		expect(type.intersects(Type.arrayType([Type.Integer, Type.Boolean]))).toBe(false);
		expect(type.intersects(Type.arrayType(Type.Number))).toBe(false);
	});

	it("permits an incompatible optional tuple tail to be omitted", () => {
		const homogeneous = Type.arrayType(Type.Integer);
		const optionalTuple = Type.arrayType([Type.Integer, Type.OptionalString]);
		const requiredTuple = Type.arrayType([Type.Integer, Type.String]);
		expect(homogeneous.intersects(optionalTuple)).toBe(true);
		expect(optionalTuple.intersects(homogeneous)).toBe(true);
		expect(homogeneous.intersects(requiredTuple)).toBe(false);
		expect(requiredTuple.intersects(homogeneous)).toBe(false);
	});

	it("permits incompatible optional tails in overlapping tuples", () => {
		const strings = Type.arrayType([Type.Integer, Type.OptionalString]);
		const booleans = Type.arrayType([Type.Integer, Type.OptionalBoolean]);
		expect(strings.intersects(booleans)).toBe(true);
		expect(booleans.intersects(strings)).toBe(true);
	});

	it("recognizes compatible object constraints", () => {
		const left = Type.objectType([["a", Type.Integer]]);
		const right = Type.objectType([["b", Type.String]]);
		expect(left.intersects(right)).toBe(true);
		expect(right.intersects(left)).toBe(true);
		expect(left.intersects(Type.objectType([["a", Type.Number]]))).toBe(true);
		expect(left.intersects(Type.objectType([["a", Type.String]]))).toBe(false);
	});

	it("recognizes partially overlapping function types", () => {
		const left = Type.functionType([
			[Type.union(Type.Integer, Type.String), [Type.union(Type.Integer, Type.String)]],
		]);
		const right = Type.functionType([
			[Type.union(Type.String, Type.Boolean), [Type.union(Type.String, Type.Boolean)]],
		]);
		expect(left.intersects(right)).toBe(true);
		expect(right.intersects(left)).toBe(true);
	});

	it("ignores incompatible optional trailing function parameters", () => {
		const left = Type.functionType([[Type.Boolean, [Type.Integer, Type.OptionalString]]]);
		const right = Type.functionType([[Type.Boolean, [Type.Integer, Type.OptionalBoolean]]]);
		expect(left.intersects(right)).toBe(true);
		expect(right.intersects(left)).toBe(true);
	});

	it("rejects function types without a compatible call", () => {
		const acceptsInteger = Type.functionType([[Type.Boolean, [Type.Integer]]]);
		const acceptsString = Type.functionType([[Type.Boolean, [Type.String]]]);
		const requiresTwo = Type.functionType([[Type.Boolean, [Type.Integer, Type.String]]]);
		const variadic = Type.functionType([[Type.Boolean, [Type.arrayType(Type.Integer)], { variadic: true }]]);
		expect(acceptsInteger.intersects(acceptsString)).toBe(false);
		expect(acceptsInteger.intersects(requiresTwo)).toBe(false);
		expect(acceptsInteger.intersects(variadic)).toBe(false);
	});
});

describe("Type atom lookup test", () => {
	it("lists array and object alternatives in a mixed union", () => {
		const type = Type.union(
			Type.Boolean,
			Type.arrayType(Type.Integer),
			Type.arrayType(Type.String),
			Type.objectType([["value", Type.Integer]]),
			Type.objectType([["value", Type.String]]),
		);
		const arrays = type.arrayAtoms();
		const objects = type.objectAtoms();
		expect(arrays).toHaveLength(2);
		expect(objects).toHaveLength(2);
		for (const expected of [Type.Integer, Type.String]) {
			expect(arrays.some((atom) => atom.valType(0)?.equals(expected))).toBe(true);
			expect(objects.some((atom) => atom.valType("value")?.equals(expected))).toBe(true);
		}
		expect(Type.Any.arrayAtoms()).toHaveLength(1);
		expect(Type.Any.arrayAtoms()[0].equals(Type.Array.arrayAtoms()[0])).toBe(true);
		expect(Type.Any.objectAtoms()).toHaveLength(1);
		expect(Type.Any.objectAtoms()[0].equals(Type.Object.objectAtoms()[0])).toBe(true);
	});
});

describe("Type value acceptance test", () => {
	it("checks every value in a homogeneous array", () => {
		const type = Type.arrayType(Type.Number);
		expect(type.acceptsValue([1, 2n])).toBe(true);
		expect(type.acceptsValue([1, "2"])).toBe(false);
		expect(type.acceptsValue([])).toBe(true);
	});

	it("checks tuple prefixes and permits additional values", () => {
		const type = Type.arrayType([Type.Integer, Type.String]);
		const optionalType = Type.arrayType([Type.Integer, Type.OptionalString]);
		const unknownType = Type.arrayType([Type.Integer, Type.Any]);
		expect(type.acceptsValue([1n, "two", true])).toBe(true);
		expect(type.acceptsValue([1n])).toBe(false);
		expect(type.acceptsValue([1n, false])).toBe(false);
		expect(optionalType.acceptsValue([1n])).toBe(true);
		expect(unknownType.acceptsValue([1n])).toBe(true);
	});

	it("checks object properties recursively and permits additional properties", () => {
		const type = Type.objectType([
			["items", Type.arrayType(Type.Integer)],
			["label", Type.OptionalString],
		]);
		expect(type.acceptsValue({ items: [1n, 2n], extra: true })).toBe(true);
		expect(type.acceptsValue({ items: [1n], label: "one" })).toBe(true);
		expect(type.acceptsValue({ items: [1n], label: false })).toBe(false);
		expect(type.acceptsValue({ items: [1n, "two"] })).toBe(false);
		expect(type.acceptsValue({ label: "missing items" })).toBe(false);
	});

	it("does not use inherited properties to satisfy object constraints", () => {
		const type = Type.objectType([["value", Type.Integer]]);
		const value = Object.create({ value: 1n }) as { value: bigint };
		expect(type.acceptsValue(value)).toBe(false);
	});

	it("does not use inherited array slots to satisfy tuple constraints", () => {
		const type = Type.arrayType([Type.Integer, Type.String]);
		const value = Array<string>(2);
		value[1] = "two";
		Object.setPrototypeOf(value, { 0: 1n });
		expect(type.acceptsValue(value)).toBe(false);
	});

	it("treats sparse homogeneous items as undefined", () => {
		const value = Array<bigint>(2);
		value[1] = 1n;
		expect(Type.arrayType(Type.OptionalInteger).acceptsValue(value)).toBe(true);
		expect(Type.arrayType(Type.Integer).acceptsValue(value)).toBe(false);
	});

	it("preserves unknown and broad structured types", () => {
		expect(Type.Any.acceptsValue({ value: [1, "two"] })).toBe(true);
		expect(Type.Array.acceptsValue([1, "two", true])).toBe(true);
		expect(Type.Object.acceptsValue({ value: 1 })).toBe(true);
		expect(Type.Function.acceptsValue(() => undefined)).toBe(true);
	});
});

describe("Uniform object type test", () => {
	it("checks every source value type during acceptance", () => {
		const type = Type.objectType(Type.Integer);
		expect(type.accepts(Type.objectType([["a", Type.Integer], ["b", Type.Integer]]))).toBe(true);
		expect(type.accepts(Type.objectType([["a", Type.Integer], ["b", Type.String]]))).toBe(false);
		expect(type.accepts(Type.objectType(Type.Integer))).toBe(true);
		expect(type.accepts(Type.objectType(Type.String))).toBe(false);
		expect(Type.objectType(Type.OptionalInteger)
			.accepts(Type.objectType([["a", Type.String]]))).toBe(false);
	});

	it("does not guarantee the existence of named properties", () => {
		const type = Type.objectType(Type.Integer);
		expect(Type.objectType([["a", Type.Integer]]).accepts(type)).toBe(false);
		expect(Type.objectType([["a", Type.OptionalInteger]]).accepts(type)).toBe(true);
		expect(Type.objectType([["a", Type.OptionalString]]).accepts(type)).toBe(false);
	});

	it("supplies uniform constraints for property inference without changing equality", () => {
		const type = Type.objectType(Type.Integer);
		expect(type.objectAtomValType("a").equals(Type.Integer)).toBe(true);
		expect(type.objectAtomValType("").equals(Type.Integer)).toBe(true);
		expect(Type.union(type, Type.objectType(Type.Float))
			.objectAtomValType("a").equals(Type.Number)).toBe(true);
		expect(type.equals(Type.objectType([["a", Type.Integer]]))).toBe(false);
		expect(Type.objectType([["a", Type.Integer]]).equals(type)).toBe(false);
	});

	it.each<[Type, boolean]>([
		[Type.objectType([["a", Type.Integer]]), true],
		[Type.objectType([["a", Type.String]]), false],
		[Type.objectType([["a", Type.OptionalString]]), true],
		[Type.objectType([["a", Type.Null]]), true],
		[Type.objectType([["a", Type.union(Type.Integer, Type.String)]]), true],
		[Type.objectType(Type.String), true],
	])("compares intersections with %s symmetrically", (other, expected) => {
		const type = Type.objectType(Type.Integer);
		expect(type.intersects(other)).toBe(expected);
		expect(other.intersects(type)).toBe(expected);
	});

	it("checks uniform values recursively and accepts empty objects", () => {
		const type = Type.objectType(Type.objectType(Type.Integer));
		expect(type.acceptsValue({})).toBe(true);
		expect(type.acceptsValue({ a: {}, b: { count: 1n } })).toBe(true);
		expect(type.acceptsValue({ a: { count: 1n, other: "bad" } })).toBe(false);
	});
});

describe("Function argument test", () => {
	it("identifies generic signatures by their omitted parameter list", () => {
		const type = Type.functionType([
			[Type.Any, [], { variadic: true }],
			[Type.Integer, [], { variadic: true, asynchronous: true }],
			[Type.Any, []],
			[Type.Integer, [Type.arrayType(Type.Integer)], { variadic: true }],
		]);
		expect(type.functionAtoms()[0].signatures().map((signature) => signature.isGeneric)).toEqual([true, true, false, false]);
	});

	it("uses ~>{} for generic callables and ->{} for an explicit synchronous signature", () => {
		expect(Type.Function).toBe(Type.AsynchronousFunction);
		expect(Type.functionType().equals(Type.AsynchronousFunction)).toBe(true);
		expect(Type.of(() => 1n).equals(Type.AsynchronousFunction)).toBe(true);
		expect(Type.functionType([[Type.Any, [], { variadic: true }]]).equals(Type.SynchronousFunction)).toBe(true);
	});

	it("accepts procedures only where asynchronous calls are allowed", () => {
		const sync = Type.functionType([[Type.Integer, []]]);
		const asynchronous = Type.functionType([[Type.Integer, [], { asynchronous: true }]]);
		expect(sync.accepts(asynchronous)).toBe(false);
		expect(asynchronous.accepts(sync)).toBe(true);
		expect(asynchronous.accepts(asynchronous)).toBe(true);
		expect(Type.SynchronousFunction.accepts(asynchronous)).toBe(false);
		expect(Type.SynchronousFunction.accepts(sync)).toBe(true);
		expect(Type.Function.accepts(sync)).toBe(true);
		expect(Type.Function.accepts(asynchronous)).toBe(true);
	});

	it("distinguishes missing function types from explicit any", () => {
		const noArguments = Type.functionType([[Type.Boolean, []]]);
		const typedArgument = Type.functionType([[Type.Integer, [Type.String]]]);
		const anyArgument = Type.functionType([[Type.Any, [Type.Any]]]);

		expect(Type.Integer.functionAtomRetType()).toBeUndefined();
		expect(Type.Integer.functionAtomArgType(0)).toBeUndefined();
		expect(noArguments.functionAtomArgType(0)).toBeUndefined();
		expect(Type.union(noArguments, typedArgument).functionAtomArgType(0)?.equals(Type.String)).toBe(true);
		expect(Type.union(noArguments, anyArgument).functionAtomArgType(0)?.isAny).toBe(true);
		expect(Type.union(typedArgument, anyArgument).functionAtomRetType()?.isAny).toBe(true);
	});

	it("compares optional function argument types", () => {
		const expected = Type.functionType([
			[Type.Boolean, [Type.Integer, Type.OptionalString]],
		]);

		expect(expected.accepts(Type.functionType([
			[Type.Boolean, [Type.Integer, Type.OptionalString]],
		]))).toBe(true);

		expect(expected.accepts(Type.functionType([
			[Type.Boolean, [Type.Integer, Type.OptionalBoolean]],
		]))).toBe(false);
	});

	it("checks function arguments contravariantly", () => {
		const acceptsInteger = Type.functionType([[Type.Boolean, [Type.Integer]]]);
		const acceptsNumber = Type.functionType([[Type.Boolean, [Type.Number]]]);

		expect(acceptsInteger.accepts(acceptsNumber)).toBe(true);
		expect(acceptsNumber.accepts(acceptsInteger)).toBe(false);
	});

	it("checks optional function argument ranges", () => {
		const acceptsOne = Type.functionType([[Type.Boolean, [Type.Integer]]]);
		const acceptsOneOrTwo = Type.functionType([[Type.Boolean, [Type.Integer, Type.OptionalString]]]);
		const requiresTwo = Type.functionType([[Type.Boolean, [Type.Integer, Type.String]]]);

		expect(acceptsOne.accepts(acceptsOneOrTwo)).toBe(true);
		expect(acceptsOneOrTwo.accepts(acceptsOne)).toBe(true);
		expect(acceptsOne.accepts(requiresTwo)).toBe(false);
		expect(acceptsOneOrTwo.accepts(requiresTwo)).toBe(false);
	});

	it("preserves nullability when matching a parameter before a required one", () => {
		const nullableFirst = Type.functionType([[Type.Boolean, [Type.OptionalInteger, Type.Integer]]]);
		const requiredFirst = Type.functionType([[Type.Boolean, [Type.Integer, Type.Integer]]]);

		expect(nullableFirst.accepts(requiredFirst)).toBe(false);
		expect(requiredFirst.accepts(nullableFirst)).toBe(true);
	});

	it("distinguishes fixed and variadic function signatures", () => {
		const fixed = Type.functionType([[Type.Boolean, [Type.Integer]]]);
		const variadic = Type.functionType([[Type.Boolean, [Type.arrayType(Type.Integer)], { variadic: true }]]);

		expect(fixed.accepts(variadic)).toBe(false);
		expect(variadic.accepts(fixed)).toBe(false);
		expect(variadic.accepts(Type.functionType([
			[Type.Boolean, [Type.arrayType(Type.Integer)], { variadic: true }],
		]))).toBe(true);
	});
});

describe("Variadic function argument test", () => {
	it.each([Type.String, Type.arrayType([Type.Integer, Type.Integer])])("rejects a host rest parameter of type %s", (type) => {
		expect(() => Type.functionType([[Type.Integer, [type], { variadic: true }]]))
			.toThrow(/variadic function argument must be of uniform array type/);
	});
});
