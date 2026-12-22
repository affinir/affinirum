import { Affinirum, Type } from "../../src/index.js";

describe("Function argument test", () => {
	it("parses and evaluates full script", async () => {
		const script = new Affinirum(`
val cnum = 1000 + myvr;
val cint = 01000;
val cstr = "thestring";
var $vnum = cnum + cstr.Length;
var _vnum = $vnum + 1;
var vint = if myvr > 1000 then {cint + cnum} else {cint - cnum};
var vstr = cstr + cnum.Format; // test comment
val carr1 = [1, 2, 3, 4];
var varr2 = [5, 6, 7, 8] + carr1;
val cobj = [ "a": 1, "b": 2 ];
var vobj = Object.Merge([ "x": 3, "abcdef": 4 ], cobj);
val cfunc = -> (x: integer, y: integer, z: integer) : string {
  (x + y + z + cnum + vint + _vnum).Format;
};
var vfunc = -> (f: ->(integer, integer, integer):(string){}):string { /// tetsstts ///
  f(1, 2, (cobj."a":integer) + (vobj."b":integer))
};
vfunc(cfunc)
		`);
		expect(await script.evaluate({ myvr: 100 }) as string).toBe("2116.0");
	});
	it("restores block-local variables across recursive calls", async () => {
		const script = new Affinirum("val f=->(n:integer):integer { if n<=1 then {1}else{val x=n;f(n-1)*x}};f(5)");
		expect(await script.evaluate() as bigint).toBe(120n);
	});
	it.each([
		"->(n,n) { n}",
		"->(n:integer,m:integer,n:integer):integer { n}",
	])("rejects duplicate function arguments in %s", (definition) => {
		expect(() => new Affinirum(definition)).toThrow(/duplicate function argument name n/);
	});
	it("allows separate functions to reuse the same argument name", async () => {
		const script = new Affinirum("val first=->(n:integer):integer { n};val second=->(n:integer):integer { n+1};[first(1),second(2)]");
		expect<unknown>(await script.evaluate()).toEqual([1n, 3n]);
	});
	it("checks different uses of an untyped parameter", async () => {
		const expression = new Affinirum("->(x):(float|integer) { val first=x-1;x='two';first+x.Length}");
		expect(expression.type.equals(Type.functionType([[Type.Number, [Type.Any]]]))).toBe(true);
		const func = await expression.evaluate() as (value: bigint | number) => bigint | number;
		expect(func(4n)).toBe(6n);
		expect(func(4)).toBe(6);
	});

	it("uses the declared variadic signature after a later assignment", async () => {
		const expression = new Affinirum("var f:->(...integer):[...integer]{}=->(items:...integer):[...integer] { []};f=->(items:...integer):[...integer] { items};f(1,2)");
		expect(expression.type.equals(Type.arrayType(Type.Integer))).toBe(true);
		expect(await expression.evaluate()).toEqual([1n, 2n]);
	});

	it("does not combine arguments from separate overloads", () => {
		const type = Type.functionType([
			[Type.Integer, [Type.Integer, Type.String]],
			[Type.Integer, [Type.String, Type.Integer]],
		]);
		expect(() => new Affinirum("f(1,1)", { variables: { f: type } }))
			.toThrow(/cannot be called with 2 argument/);
		expect(() => new Affinirum("f(1,\"x\")", { variables: { f: type } })).not.toThrow();
		expect(() => new Affinirum("f(\"x\",1)", { variables: { f: type } })).not.toThrow();
	});

	it("requires the static arguments to match one complete overload", () => {
		const type = Type.functionType([
			[Type.Integer, [Type.Integer, Type.String]],
			[Type.Integer, [Type.String, Type.Integer]],
		]);
		const arg = Type.union(Type.Integer, Type.String);
		expect(() => new Affinirum("f(x,y)", { variables: { f: type, x: arg, y: arg } }))
			.toThrow(/cannot be called with 2 argument/);
	});

	it.each(["x + y", "x.Add(y)"])("requires compatible operand types in %s", async (script) => {
		const arg = Type.union(Type.Integer, Type.String);
		expect(() => new Affinirum(script, { variables: { x: arg, y: arg } })).toThrow(/cannot be called/);
		const expression = new Affinirum(script, { variables: { x: Type.String, y: Type.String } });
		expect(await expression.evaluate({ x: "one", y: "two" })).toBe("onetwo");
	});

	it.each(["Float.Abs(x)", "val abs=Float.Abs;abs(x)"])("uses the same argument checks for %s", async (script) => {
		expect(() => new Affinirum(script, { variables: { x: Type.OptionalInteger } }))
			.toThrow(/mismatch with expected type/);
		const expression = new Affinirum(script, { variables: { x: Type.Integer } });
		expect(await expression.evaluate({ x: -2n })).toBe(2);
	});

	it.each([
		"->(s:string):string { s.UpperCase}",
		"->(a:integer,b:integer):integer { a+b}",
	])("requires the call to match both functions in a union with %s", (alternative) => {
		const script = `val f=if flag then {->(n:integer):integer { n}}else{${alternative}};f(1)`;
		expect(() => new Affinirum(script)).toThrow(/cannot be called with 1 argument/);
	});

	it.each(["2", "null"])("rejects a callee union containing %s", (alternative) => {
		const script = `val f=if flag then {->(n:integer):integer { n}}else{${alternative}};f(1)`;
		expect(() => new Affinirum(script)).toThrow(/mismatch with expected type/);
	});

	it("matches one signature per callable when a union includes an overloaded function", async () => {
		const overloads = Type.functionType([
			[Type.Integer, [Type.Integer]],
			[Type.String, [Type.String]],
		]);
		const config = { variables: { overloaded: overloads } };
		const script = "val f=if flag then {overloaded}else{->(n:integer):string { n.Format}};";
		const expression = new Affinirum(script + "f(1)", config);
		expect(expression.type.equals(Type.union(Type.Integer, Type.String))).toBe(true);
		expect(await expression.evaluate({ flag: true, overloaded: (value: bigint | string) => value })).toBe(1n);
		expect(await expression.evaluate({ flag: false, overloaded: (value: bigint | string) => value })).toBe("1");
		expect(() => new Affinirum(script + "f('two')", config)).toThrow(/cannot be called with 1 argument/);
	});

	it("checks the static arguments against each callable type in a union", () => {
		const integer = Type.functionType([[Type.Integer, [Type.Integer]]]);
		const either = Type.functionType([[Type.Integer, [Type.union(Type.Integer, Type.String)]]]);
		expect(() => new Affinirum("(if flag then {f} else {g})(x)", {
			variables: { flag: Type.Boolean, f: integer, g: either, x: Type.union(Type.Integer, Type.String) },
		})).toThrow(/cannot be called/);
	});

	it.each([
		"var f=overloaded;f=->(n:integer):integer { n}",
		"var f=[overloaded];f[0]=->(n:integer):integer { n}",
		"var f=[overloaded];f=[->(n:integer):integer { n}]",
		"var f=['a':overloaded];f=['a':->(n:integer):integer { n}]",
	])("rejects replacing an overloaded callable with a single signature in %s", (script) => {
		const overloads = Type.functionType([
			[Type.Integer, [Type.Integer]],
			[Type.String, [Type.String]],
		]);
		expect(() => new Affinirum(script, { variables: { overloaded: overloads } })).toThrow(overloads.toString());
	});

	it.each([false, true])("revalidates compiled arguments with variadic=%s", async (variadic) => {
		const type = Type.functionType([
			[Type.Integer, [Type.Integer, variadic ? Type.arrayType(Type.String) : Type.String], { variadic }],
			[Type.Integer, [Type.String, variadic ? Type.arrayType(Type.Integer) : Type.Integer], { variadic }],
		]);
		const call = variadic ? "f(x=1,y=1,y=1)" : "f(x=1,y=1)";
		expect(() => new Affinirum(`var x:integer|string=0;var y:integer|string=0;${call}`, { variables: { f: type } }))
			.toThrow(new RegExp(`cannot be called with ${variadic ? 3 : 2} argument`));
		const expression = new Affinirum("var x:integer|string=0;f(x=1,x='two')", { variables: { f: type } });
		expect(await expression.evaluate({ f: (value: bigint | string) => typeof value === "bigint" ? value : BigInt(value.length) }))
			.toBe(1n);
	});

	it("infers an implicit input passed through an argument block", async () => {
		const expression = new Affinirum("val f=->(n:integer):integer { n};f({x})");
		expect(expression.variables().x.equals(Type.Integer)).toBe(true);
		expect(await expression.evaluate({ x: 1n })).toBe(1n);
	});

	it.each(["{x}", "if choose then {x}else{1}", "{val y=x;y}"])("checks the compiled argument type of %s", (argument) => {
		expect(() => new Affinirum(`val f=->(n:integer):integer { n};f(${argument})`, {
			variables: { x: Type.union(Type.Integer, Type.String), choose: Type.Boolean },
		})).toThrow(/mismatch with expected type integer/);
	});

	it.each<[string, Type]>([
		["[x]", Type.arrayType([Type.Integer])],
		["['n':x]", Type.objectType([["n", Type.Integer]])],
	])("infers an implicit input in %s and checks a declared union at compile time", async (argument, type) => {
		const signature = Type.functionType([[Type.Integer, [type]]]);
		const expression = new Affinirum(`f(${argument})`, { variables: { f: signature } });
		expect(expression.variables().x.equals(Type.Integer)).toBe(true);
		expect(await expression.evaluate({ x: 1n, f: () => 1n })).toBe(1n);
		expect(() => new Affinirum(`f(${argument})`, {
			variables: { f: signature, x: Type.union(Type.Integer, Type.String) },
		})).toThrow(/mismatch with expected type integer/);
	});

	it("uses the compiled index type to narrow the next argument expectation", async () => {
		const type = Type.functionType([
			[Type.Integer, [Type.Integer, Type.arrayType(Type.Integer)]],
			[Type.String, [Type.String, Type.arrayType(Type.String)]],
		]);
		const expression = new Affinirum("var a:[...string]=['two'];f((a[0]:string),[value])", { variables: { f: type } });
		expect(expression.variables().value.equals(Type.String)).toBe(true);
		expect(expression.type.equals(Type.String)).toBe(true);
		expect(await expression.evaluate({
			f: (first: string, values: string[]) => first + values[0],
			value: "!",
		})).toBe("two!");
	});

	it("preserves the possible result types for a dynamic argument", () => {
		const overloads = Type.functionType([
			[Type.Integer, [Type.Integer]],
			[Type.String, [Type.String]],
		]);
		const union = Type.union(Type.Integer, Type.String);
		const expression = new Affinirum("f(x)", { variables: { f: overloads, x: Type.Any } });
		expect(expression.variables().x.equals(Type.Any)).toBe(true);
		expect(expression.type.equals(union)).toBe(true);
		expect(() => new Affinirum("f(x)", { type: Type.Integer, variables: { f: overloads, x: Type.Any } }))
			.toThrow(/mismatch with expected type integer/);
	});

	it("uses the first complete overload for typed arguments", async () => {
		const overloads = Type.functionType([
			[Type.Integer, [Type.Integer]],
			[Type.Number, [Type.Number]],
		]);
		const expression = new Affinirum("f(x)", { variables: { f: overloads, x: Type.Integer } });
		expect(expression.type.equals(Type.Integer)).toBe(true);
		expect(await expression.evaluate({ f: (value: bigint) => value, x: 1n })).toBe(1n);
	});

	it("retains array overloads until the next argument is compiled", async () => {
		const type = Type.functionType([
			[Type.Integer, [Type.arrayType(Type.Integer), Type.Integer]],
			[Type.String, [Type.arrayType(Type.String), Type.String]],
		]);
		const expression = new Affinirum("var a:[...string]=['two'];f([value],(a[0]:string))", { variables: { f: type } });
		expect(expression.type.equals(Type.String)).toBe(true);
		expect(await expression.evaluate({
			f: (values: string[], last: string) => values[0] + last,
			value: "one",
		})).toBe("onetwo");
	});

	it.each([false, true])("resolves a complete overload at compile time with variadic=%s", async (variadic) => {
		const type = Type.functionType([
			[Type.Integer, [variadic ? Type.arrayType(Type.Integer) : Type.Integer], { variadic }],
			[Type.String, [variadic ? Type.arrayType(Type.String) : Type.String], { variadic }],
		]);
		const identity = (value: bigint | string) => value;
		const expression = new Affinirum("var x:integer|string=0;f(x=1)", { variables: { f: type } });
		expect(expression.type.equals(Type.Integer)).toBe(true);
		expect(await expression.evaluate({ f: identity })).toBe(1n);
		const union = Type.union(Type.Integer, Type.String);
		expect(() => new Affinirum("f(value)", { variables: { f: type, value: union } })).toThrow(/cannot be called/);
		if (variadic) {
			expect(() => new Affinirum("var x:integer|string=0;f(x=1,x='two')", { variables: { f: type } }))
				.toThrow(/cannot be called with 2 argument/);
		}
	});

	it("rejects a callback with a narrower argument type", () => {
		expect(() => new Affinirum(`
val use = ->(f: ->(float | integer):integer{}):integer {  f(1.5) };
use(->(x:integer):integer {  x })
		`)).toThrow(/mismatch with expected type/);
	});

	it("rejects a replacement that requires an argument callers may omit", () => {
		expect(() => new Affinirum("val f:->(integer?):integer{}=->(x:integer):integer { x};f()"))
			.toThrow("cannot assign ->(integer):integer{} to ->(null|integer):integer{}");
	});

	it("allows null before a required parameter without allowing the required parameter to be omitted", async () => {
		const fn = "(->(x:integer?,y:integer):integer { y})";
		expect(await new Affinirum(`${fn}(null,2)`).evaluate()).toBe(2n);
		expect(() => new Affinirum(`${fn}(null)`)).toThrow(/cannot be called with 1 argument/);
	});

	it.each([
		"->(item:integer):boolean { item>1}",
		"->(item:integer,index:integer):boolean { index>0}",
		"->(item:integer,index:integer,items:[]):boolean { index>0 & items.Length==3}",
	])("allows Filter to use %s", async (callback) => {
		expect(await new Affinirum(`[1,2,3].Filter(${callback})`).evaluate()).toEqual([2n, 3n]);
	});
	it("infers a returned procedure and rejects it as a Filter predicate", async () => {
		const factory = "val factory=->() { ~>(x:integer) { false } };";
		const script = new Affinirum(factory + "factory()(1)");
		expect(script.asynchronous).toBe(true);
		expect(await script.evaluate()).toBe(false);
		expect(() => new Affinirum(factory + "[1,2].Filter(factory())")).toThrow();
	});
	it.each(["check ?: fallback", "check.Coalesce(fallback)"])("preserves procedure types through %s", async (callback) => {
		const source = "val check:~>(integer):boolean{}? = ~>(x:integer){ false }; val fallback=->(x:integer){ true };";
		const script = new Affinirum(`${source}(${callback})(1)`, { strict: true });
		expect(script.asynchronous).toBe(true);
		expect(await script.evaluate()).toBe(false);
		expect(() => new Affinirum(`${source}[1,2].Filter(${callback})`, { strict: true })).toThrow();
		expect(() => new Affinirum(`${source}[1,2].Derive(${callback})`, { strict: true })).toThrow();
	});
	it("accepts a synchronous fallback predicate", async () => {
		const script = new Affinirum("val check:->(integer):boolean{}?; [1,2].Filter(check ?: ->(x:integer){ x>1 })");
		expect(script.asynchronous).toBe(false);
		expect(await script.evaluate()).toEqual([2n]);
	});
	it.each<[string, RegExp]>([
		["[1].Derive(->(value:integer):integer { 'bad'})", /type string mismatch with expected type integer/],
		["['a'].Compose(->(acc:[:],key:string):string { key.CharAt(0)})", /mismatch with expected type string/],
		["[1,2].Reduce(->(a:integer,b:integer):float { a.Subtract(b)})", /type integer mismatch with expected type float/],
	])("rejects a callback whose body does not match its declared return type in %s", (script, error) => {
		expect(() => new Affinirum(script)).toThrow(error);
	});
	it("accepts optional callback results", async () => {
		const script = new Affinirum("['','a'].Derive(->(key:string):string? { if key.Length>0 then {key.CharAt(0)} else {null}})");
		expect(await script.evaluate()).toEqual([undefined, "a"]);
	});
});
