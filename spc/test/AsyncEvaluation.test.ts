import { Affinirum, Type, Value } from "../../src/index.js";

describe("Asynchronous evaluation", () => {
	const variables = {
		read: Type.functionType([[Type.Integer, [], { asynchronous: true }]]),
		check: Type.functionType([[Type.Boolean, [], { asynchronous: true }]]),
		key: Type.functionType([[Type.String, [], { asynchronous: true }]]),
		items: Type.functionType([[Type.OptionalArray, [], { asynchronous: true }]]),
	};

	it("runs a synchronous script immediately and returns its result as a promise", async () => {
		const expression = new Affinirum("read() + 1", { variables: { read: Type.functionType([[Type.Integer, []]]) } });
		let calls = 0;
		const read = () => {
			++calls;
			return 2n;
		};
		const result = expression.evaluate({ read });
		expect(calls).toBe(1);
		await expect(result).resolves.toBe(3n);
		await expect(expression.evaluate()).rejects.toThrow();
	});

	it.each([
		"['then':trap, 'n':1]",
		"=>['then':trap, 'n':1]",
		"read(); ['then':trap, 'n':1]",
		"['then':trap, 'n':read()]",
		"if read()==1 then ['then':trap, 'n':1] else null",
		"match read() when 1 then ['then':trap, 'n':1] else null",
		"proc() { ['then':trap, 'n':1] }()",
		"proc() { ->['then':trap, 'n':read()] }()",
		"=>['then':trap, 'n':read()]",
	])("uses JavaScript promise resolution for callable then in %s", async (script) => {
		const expression = new Affinirum(script, { variables: { ...variables, trap: Type.SynchronousFunction } });
		const trap = (resolve: (value: bigint) => void) => {
			resolve(7n);
			return undefined;
		};
		await expect(expression.evaluate({ trap, read: () => Promise.resolve(1n) })).resolves.toBe(7n);
	});

	it("propagates an error from then on an asynchronous intermediate result", async () => {
		const expression = new Affinirum("['then':trap, 'n':read()]['n']", {
			variables: { ...variables, trap: Type.SynchronousFunction },
		});
		const error = new Error("then failed");
		const trap = () => { throw error; };
		await expect(expression.evaluate({ trap, read: () => Promise.resolve(5n) })).rejects.toBe(error);
	});

	it("does not await objects inside a synchronous subtree", async () => {
		const expression = new Affinirum("read(); ['then':trap, 'n':1]['n']", {
			variables: { ...variables, trap: Type.SynchronousFunction },
		});
		const trap = () => { throw new Error("unexpected call to then"); };
		await expect(expression.evaluate({ trap, read: () => Promise.resolve(5n) })).resolves.toBe(1n);
	});

	it("preserves host data with non-callable then and value properties", async () => {
		const expression = new Affinirum("get()", { variables: { get: Type.AsynchronousFunction } });
		const data = { then: 1n, value: 7n };
		expect(await expression.evaluate({ get: () => data })).toBe(data);
		expect(await expression.evaluate({ get: () => Promise.resolve(data) })).toBe(data);
	});

	it("passes a procedure between evaluations without changing its result", async () => {
		const run = await new Affinirum("proc() { ['value':read()] }", { variables }).evaluate({
			read: () => Promise.resolve(7n),
		});
		const expression = new Affinirum("run()", { variables: { run: Type.AsynchronousFunction } });
		await expect(expression.evaluate({ run })).resolves.toEqual({ value: 7n });
	});

	it.each([
		"var n=0; while n<3 loop { n+=step() }; n+read()",
		"if flag then step()+step()+step() else read()",
		"match flag when true then step()+step()+step() else read()",
		"proc():integer { ->step()+step()+step() }()",
	])("runs synchronous subtrees without suspending in %s", async (script) => {
		const step = Type.functionType([[Type.Integer, []]]);
		const expression = new Affinirum(script, { variables: { ...variables, flag: Type.Boolean, step } });
		expect(expression.asynchronous).toBe(true);
		let calls = 0;
		const result = expression.evaluate({
			flag: true,
			step: () => {
				++calls;
				return 1n;
			},
			read: () => Promise.resolve(0n),
		});
		expect(calls).toBe(3);
		await expect(result).resolves.toBe(3n);
	});

	it("resolves only the asynchronous index of a nested assignment target", async () => {
		const expression = new Affinirum("var a=[[4]]; a[0]?[read()]+=2; a", { variables });
		await expect(expression.evaluate({ read: () => Promise.resolve(0n) })).resolves.toEqual([[6n]]);
	});

	it("allows deep procedure recursion with synchronous arguments and conditions", async () => {
		const script = "val countdown=proc(n:integer):integer { if n==0 then 1 else countdown(n-1) }; countdown(5000)";
		await expect(new Affinirum(script).evaluate()).resolves.toBe(1n);
	});

	it("resolves arguments in order before invoking a synchronous function", async () => {
		const script = "val sum = func(a:i64, b:i64):i64 { a + b }; sum(read(), read())";
		const events: string[] = [];
		const read = () => {
			events.push("start");
			return Promise.resolve().then(() => {
				events.push("end");
				return 2n;
			});
		};
		await expect(new Affinirum(script, { variables }).evaluate({ read })).resolves.toBe(4n);
		expect(events).toEqual(["start", "end", "start", "end"]);
	});

	it("resolves a procedure that supplies the function to call", async () => {
		const factory = Type.functionType([[Type.functionType([[Type.Integer, []]]), [], { asynchronous: true }]]);
		const expression = new Affinirum("factory()()", { variables: { factory } });
		await expect(expression.evaluate({ factory: () => Promise.resolve(() => 7n) })).resolves.toBe(7n);
	});

	it("returns a promise for every overload when one signature is asynchronous", async () => {
		const lookup = Type.functionType([
			[Type.Integer, [Type.Integer]],
			[Type.Integer, [Type.String], { asynchronous: true }],
		]);
		const config = { variables: { lookup } };
		const values = { lookup: (key: bigint | string) => typeof key === "bigint" ? key : Promise.resolve(BigInt(key)) };
		await expect(new Affinirum("lookup(1)", config).evaluate(values)).resolves.toBe(1n);
		await expect(new Affinirum("lookup('2')", config).evaluate(values)).resolves.toBe(2n);
	});

	it("passes a script procedure to a host callback", async () => {
		const callback = Type.functionType([[Type.Integer, [Type.Integer], { asynchronous: true }]]);
		const apply = Type.functionType([[Type.Integer, [callback], { asynchronous: true }]]);
		const expression = new Affinirum("apply(proc(x:i64):i64 { ->read() + x })", { variables: { ...variables, apply } });
		await expect(expression.evaluate({
			read: () => Promise.resolve(3n),
			apply: (fn: (x: bigint) => Promise<bigint>) => fn(4n),
		})).resolves.toBe(7n);
	});

	it("resolves object keys, array elements and indices in order", async () => {
		const script = "[key(): [read(), read()]][key()][read()]";
		const events: string[] = [];
		const values = [4n, 7n, 1n];
		const key = () => Promise.resolve().then(() => {
			events.push("key");
			return "data";
		});
		const read = () => Promise.resolve().then(() => {
			events.push("read");
			return values.shift();
		});
		await expect(new Affinirum(script, { variables }).evaluate({ key, read })).resolves.toBe(7n);
		expect(events).toEqual(["key", "read", "read", "key", "read"]);
	});

	it("captures a nested assignment target and its old value before the right operand", async () => {
		const data = [[10n]];
		const expression = new Affinirum("items()[read()][read()] += read()", {
			variables: { ...variables, items: Type.functionType([[Type.Array, [], { asynchronous: true }]]) },
		});
		let calls = 0;
		const read = () => Promise.resolve().then(() => {
			if (++calls < 3) {
				return 0n;
			}
			data[0][0] = 20n;
			return 3n;
		});
		await expect(expression.evaluate({ items: () => Promise.resolve(data), read })).resolves.toBe(13n);
		expect(data).toEqual([[13n]]);
		expect(calls).toBe(3);
	});

	it.each<[string, Value]>([
		["false and check()", false],
		["true or check()", true],
		["1 ?: read()", 1n],
		["var a = false; a &= check(); a", false],
		["var a = true; a |= check(); a", true],
		["items()?.Slice(read())", undefined],
		["items()?[read()]", undefined],
		["items()?[read()] = read()", undefined],
	])("skips unused operands in %s", async (script, result) => {
		const fail = () => { throw new Error("unexpected call"); };
		const values = { items: () => Promise.resolve(undefined), read: fail, check: fail };
		await expect(new Affinirum(script, { variables }).evaluate(values)).resolves.toBe(result);
	});

	it("evaluates only the selected branches of if and match", async () => {
		const script = "if check() then read() else match read() when read() then read() when read() then 0 else read()";
		let calls = 0;
		const read = () => Promise.resolve(++calls <= 2 ? 1n : 5n);
		const check = () => Promise.resolve(false);
		await expect(new Affinirum(script, { variables }).evaluate({ check, read })).resolves.toBe(5n);
		expect(calls).toBe(3);
	});

	it("awaits loop conditions and handles next and exit", async () => {
		const script = "var x = 0; while check() loop { x += read(); if x < 5 then next else exit } until check(); x";
		const conditions = [true, false, true];
		const check = () => Promise.resolve(conditions.shift());
		const read = () => Promise.resolve(3n);
		await expect(new Affinirum(script, { variables }).evaluate({ check, read })).resolves.toBe(6n);
		expect(conditions).toHaveLength(0);
	});

	it("returns a callable procedure that collects its variadic arguments", async () => {
		const expression = new Affinirum("proc(args: ...i64) { ->[args, read()] }", { variables });
		const run = await expression.evaluate({ read: () => Promise.resolve(3n) }) as (...args: bigint[]) => Promise<Value>;
		await expect(run(1n, 2n)).resolves.toEqual([[1n, 2n], 3n]);
	});

	it("isolates local returns and script results across concurrent evaluations", async () => {
		const expression = new Affinirum("val run = proc():i64 { ->read() }; =>run() + 1", { variables });
		const first = expression.evaluate({ read: () => Promise.resolve(1n) });
		const second = expression.evaluate({ read: () => Promise.resolve(2n) });
		await expect(Promise.all([first, second])).resolves.toEqual([2n, 3n]);
	});

	it("propagates a script result through a procedure", async () => {
		const expression = new Affinirum("val run = proc():i64 { =>read() }; run(); 0", { variables });
		await expect(expression.evaluate({ read: () => Promise.resolve(7n) })).resolves.toBe(7n);
	});

	it("checks casts after resolution and normalizes a null result", async () => {
		const config = { variables: { get: Type.AsynchronousFunction } };
		const expression = new Affinirum("(get():integer)", config);
		await expect(expression.evaluate({ get: () => Promise.resolve(2n ** 63n) })).resolves.toBe(-(2n ** 63n));
		await expect(expression.evaluate({ get: () => Promise.resolve("text") })).rejects.toThrow(/cannot cast/);
		await expect(new Affinirum("=>get()", config).evaluate({ get: () => Promise.resolve(null) })).resolves.toBeUndefined();
	});

	it("propagates host exceptions and rejections without running the next statement", async () => {
		const expression = new Affinirum("read(); read()", { variables });
		const error = new Error("read failed");
		let calls = 0;
		const read = () => {
			if (++calls === 1) {
				throw error;
			}
			return Promise.reject(error);
		};
		await expect(expression.evaluate({ read })).rejects.toBe(error);
		await expect(expression.evaluate({ read })).rejects.toBe(error);
		expect(calls).toBe(2);
	});

	it.each(["sync()", "sync(); read()", "sync(read())"])("rejects a promise from a synchronous call in %s", async (script) => {
		const expression = new Affinirum(script, { variables: { ...variables, sync: Type.SynchronousFunction } });
		const values = { read: () => Promise.resolve(1n), sync: () => Promise.resolve(2n) };
		await expect(expression.evaluate(values)).rejects.toThrow(/synchronous function/);
	});
});
