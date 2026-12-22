import { Affinirum, Type } from "../../../src/index.js";
import { Constant } from "../../../src/Constant.js";
import { ParserState } from "../../../src/ParserState.js";
import { ArrayNode } from "../../../src/node/ArrayNode.js";
import { CallNode } from "../../../src/node/CallNode.js";
import { ConstantNode } from "../../../src/node/ConstantNode.js";

const variables = {
	flag: Type.Boolean,
	read: Type.functionType([[Type.Integer, [], { asynchronous: true }]]),
	check: Type.functionType([[Type.Boolean, [], { asynchronous: true }]]),
	key: Type.functionType([[Type.String, [], { asynchronous: true }]]),
	items: Type.functionType([[Type.Array, [], { asynchronous: true }]]),
	factory: Type.functionType([[Type.functionType([[Type.Integer, []]]), [], { asynchronous: true }]]),
};

describe("Affinirum.asynchronous", () => {
	it.each([
		"read()",
		"factory()()",
		"1 + read()",
		"read(); 1",
		"[1, read()]",
		"[key(): 1]",
		"['item': read()]",
		"items()[0]",
		"[1][read()]",
		"var n = 0; n = read()",
		"var a = [1]; a[read()] = 2",
		"var a = [1]; a[read()] += 2",
		"(read(): integer)",
		"^^read()",
		"if check() then 1 else 2",
		"if flag then read() else 2",
		"if flag then 1 else read()",
		"match read() when 1 then 2 else 3",
		"match 1 when read() then 2 else 3",
		"match 1 when 1 then read() else 3",
		"match 1 when 2 then 3 else read()",
		"while check() loop 1",
		"loop read() until true",
		"loop 1 until check()",
		"val f = read; f()",
	])("detects asynchronous calls in %s", (script) => {
		expect(new Affinirum(script, { strict: true, variables }).asynchronous).toBe(true);
	});

	it.each([
		"1 + 2",
		"Integer.Random(10)",
		"read",
		"[read]",
		"if false then read() else 1",
		"if true then 1 else read()",
		"val f = ~>():integer { read() }; 1",
		"var a = [1]; a[0] = 2; loop exit",
	])("keeps %s synchronous", (script) => {
		expect(new Affinirum(script, { strict: true, variables }).asynchronous).toBe(false);
	});

	it("caches each node's asynchronous flag until that node is recompiled", () => {
		const span = new ParserState("read()").next().start();
		const fn = new Constant(() => 1n, variables.read);
		const call = new CallNode(span, new ConstantNode(span, fn), []);
		const array = new ArrayNode(span, [call]).compile();
		expect(call.asynchronous).toBe(true);
		expect(array.asynchronous).toBe(true);
		fn.type = Type.functionType([[Type.Integer, [], { volatile: true }]]);
		expect(call.asynchronous).toBe(true);
		call.compile();
		expect(call.asynchronous).toBe(false);
		expect(array.asynchronous).toBe(true);
		array.compile();
		expect(array.asynchronous).toBe(false);
	});
});

describe("Function and procedure declarations", () => {
	it.each([
		["->():i64 { 1 }", "->():integer{}", false],
		["->() { ^1 }", "->():integer{}", false],
		["~>():i64 { 1 }", "~>():integer{}", true],
		["~>() { ^1 }", "~>():integer{}", true],
	] as const)("recognizes %s declarations and calls", (script, type, asynchronous) => {
		const expression = new Affinirum(script);
		expect(expression.type.toString()).toBe(type);
		expect(expression.asynchronous).toBe(false);
		expect(new Affinirum(script + "()").asynchronous).toBe(asynchronous);
	});

	it.each([
		"->() { read() }",
		"->() { ^read() }",
		"val f = ~>() { 1 }; ->() { f() }",
		"->(f:~>():integer{}):integer { f() }",
		"~>() { val f = ->() { read() }; f() }",
	])("rejects asynchronous calls inside synchronous functions in %s", (script) => {
		expect(() => new Affinirum(script, { strict: true, variables })).toThrow(/asynchronous operation/);
	});

	it("checks the enclosing function's declared type during nested recursion", () => {
		const script = `val outer = ~>(n:integer):integer {
			val inner = ~>():integer { outer(n - 1) };
			if n == 0 then read() else inner()
		}; outer(1)`;
		const config = { strict: true, variables };
		expect(new Affinirum(script, config).asynchronous).toBe(true);
		expect(() => new Affinirum(script.replace("~>()", "->()"), config)).toThrow(/asynchronous operation/);
	});

	it("accepts synchronous and asynchronous callbacks in an asynchronous parameter", () => {
		const apply = "val apply = ~>(f:~>():integer{}):integer { f() };";
		expect(new Affinirum(apply + "apply(->():integer { 1 })").asynchronous).toBe(true);
		expect(new Affinirum(apply + "apply(read)", { variables }).asynchronous).toBe(true);
		expect(() => new Affinirum("val f:->():integer{} = ~>():integer { 1 }")).toThrow();
	});

	it.each<[string, Type]>([
		["->{}", Type.SynchronousFunction],
		["~>{}", Type.AsynchronousFunction],
		["->(){}", Type.functionType([[Type.Any, []]])],
		["~>(){}", Type.functionType([[Type.Any, [], { asynchronous: true }]])],
		["->(string):integer{}", Type.functionType([[Type.Integer, [Type.String]]])],
		["~>():buffer{}", Type.functionType([[Type.Buffer, [], { asynchronous: true }]])],
		["->:integer{}", Type.functionType([[Type.Integer, [], { variadic: true }]])],
		["~>:integer{}", Type.functionType([[Type.Integer, [], { variadic: true, asynchronous: true }]])],
	])("round-trips %s through the parser and signature options", (annotation, expected) => {
		const { type } = new Affinirum(`(value:${annotation})`, { variables: { value: Type.Any } });
		expect(type.equals(expected)).toBe(true);
		expect(type.toString()).toBe(annotation);
		expect(Type.functionType(type.functionSignatures()).equals(type)).toBe(true);
		const optional = type.optionalFirstParameter();
		expect(optional.isAsynchronousFunction).toBe(type.isAsynchronousFunction);
		expect(optional.isVariadicFunction).toBe(type.isVariadicFunction);
		expect(optional.functionAtomRetType()?.equals(expected.functionAtomRetType()?.toOptional())).toBe(true);
	});

	it("distinguishes generic functions from generic procedures", () => {
		const f = "val f:->{} = ->() { 1 };";
		const p = "val p:~>{} = ~>() { 1 };";
		expect(new Affinirum(f + "f(1, 'text')").asynchronous).toBe(false);
		expect(new Affinirum(p + "p(1, 'text')").asynchronous).toBe(true);
		expect(() => new Affinirum("val f:->{} = ~>() { 1 }")).toThrow();
	});

	it.each(["->", "~>"])("treats %s called through ~>{} as asynchronous", (arrow) => {
		const declaration = `val callback:~>{} = ${arrow}() { 1 };`;
		expect(new Affinirum(declaration + "callback()").asynchronous).toBe(true);
		expect(() => new Affinirum(declaration + "->() { callback() }")).toThrow(/asynchronous operation/);
	});

	it("treats calls through the generic host function type as asynchronous", () => {
		const config = { variables: { callback: Type.Function } };
		expect(new Affinirum("callback(1)", config).asynchronous).toBe(true);
		expect(() => new Affinirum("->() { callback() }", config)).toThrow(/asynchronous operation/);
	});

	it("checks procedure argument and return types", () => {
		const declaration = "val p:~>(buffer):i64{} = ~>(data:buffer):i64 { ^data.Length };";
		const expression = new Affinirum(declaration + "p(`ab`)");
		expect(expression.type.equals(Type.Integer)).toBe(true);
		expect(expression.asynchronous).toBe(true);
		expect(() => new Affinirum(declaration + "p('text')")).toThrow();
		expect(() => new Affinirum("~>():i64 { 'text' }")).toThrow();
	});

	it.each(["->", "~>"])("distinguishes omitted and empty parameter lists for %s", (kind) => {
		const declaration = `val callback:${kind}(){} = ->():i64 { 1 };`;
		const call = new Affinirum(declaration + "callback()");
		expect(call.asynchronous).toBe(kind === "~>");
		expect(call.type.isAny).toBe(true);
		expect(() => new Affinirum(declaration + "callback(1)")).toThrow();

		const generic = `val callback:${kind}:i64{} = ->(x:string):i64 { 1 };`;
		for (const args of ["", "'a'", "1, 'a'"]) {
			const expression = new Affinirum(generic + `callback(${args})`);
			expect(expression.asynchronous).toBe(kind === "~>");
			expect(expression.type.equals(Type.Integer)).toBe(true);
		}
		expect(() => new Affinirum(`val f:${kind}:i64{} = ->():string { 'a' }`)).toThrow();
		expect(() => new Affinirum(`(->():string { 'a' }:${kind}:i64{})`)).toThrow(/cannot cast/);
	});

	it.each([
		"~>(x:...integer):integer { 1 }",
		"~>(f:~>(string):integer{}):integer { f('a') }",
		"~>(f:~>{}):any { f() }",
		"~>(f:~>(integer):integer{}&~>(string):integer{}):integer { f(1) }",
	])("round-trips the declared type of %s", (script) => {
		const type = new Affinirum(script).type;
		const parsed = new Affinirum(`(value:${type})`, { variables: { value: Type.Any } }).type;
		expect(type.isAsynchronousFunction).toBe(true);
		expect(parsed.equals(type)).toBe(true);
	});

	it.each([
		["~>(integer):float{}&->(string):float{}", "'text'"],
		["->(integer):float{}&~>(string):float{}", "1"],
		["->():float{}&~>(integer):float{}", ""],
		["->(string):integer{}&~>{}", "'text'"],
	])("preserves the markers in %s and treats every call as asynchronous", (type, argument) => {
		const declaration = `val f:${type} = host;`;
		const config = { variables: { host: Type.Any } };
		const expression = new Affinirum(declaration + "f", config);
		expect(expression.type.toString()).toBe(type);
		expect(new Affinirum(declaration + `f(${argument})`, config).asynchronous).toBe(true);
		expect(() => new Affinirum(declaration + `->() { f(${argument}) }`, config)).toThrow(/asynchronous operation/);
	});

	it.each([
		"func() { 1 }",
		"function() { 1 }",
		"proc() { 1 }",
		"procedure() { 1 }",
	])("rejects the former declaration syntax in %s", (script) => {
		expect(() => new Affinirum(script)).toThrow();
	});

	it.each([
		"func~() { 1 }",
		"function~() { 1 }",
		"~func() { 1 }",
		"proc~() { 1 }",
	])("rejects the old marker in %s", (script) => {
		expect(() => new Affinirum(script)).toThrow(/unexpected symbol ~/);
	});
});
