import { setImmediate } from "node:timers/promises";
import { Affinirum, Type } from "../../src/index.js";

describe("Concurrent expressions", () => {
	const variables = {
		first: Type.functionType([[Type.Integer, [], { asynchronous: true }]]),
		second: Type.functionType([[Type.String, [], { asynchronous: true }]]),
		sync: Type.functionType([[Type.Integer, []]]),
	};

	it.each<[string, string[]]>([
		["[first(), second(), 3]", ["first"]],
		["all [first(), second(), 3]", ["first", "second"]],
	])("starts the expected calls before waiting and preserves source order in %s", async (source, started) => {
		const expression = new Affinirum(source, { variables });
		expect(expression.type.toString()).toBe("[integer,string,integer]");
		const events: string[] = [];
		const result = expression.evaluate({
			first: () => {
				events.push("first");
				return setImmediate(1n);
			},
			second: () => {
				events.push("second");
				return Promise.resolve("two");
			},
		});
		expect(events).toEqual(started);
		await expect(result).resolves.toEqual([1n, "two", 3n]);
	});

	it("waits for ordinary failures and collects them in source order", async () => {
		const expression = new Affinirum("all [first(), 1, sync(), second()]", { variables });
		const errors = [new Error("late"), new Error("sync"), new Error("early")];
		const result = expression.evaluate({
			first: async () => {
				await setImmediate();
				throw errors[0];
			},
			sync: () => { throw errors[1]; },
			second: () => Promise.reject(errors[2]),
		});
		await expect(result).rejects.toBeInstanceOf(AggregateError);
		await expect(result).rejects.toMatchObject({ errors });
	});

	it("aggregates a single failure even when other branches succeed", async () => {
		const expression = new Affinirum("all [1, first()]", { variables });
		const error = new Error("failure");
		const result = expression.evaluate({ first: () => Promise.reject(error) });
		await expect(result).rejects.toBeInstanceOf(AggregateError);
		await expect(result).rejects.toMatchObject({ errors: [error] });
	});

	it("returns the first race result and lets the other branch finish", async () => {
		const expression = new Affinirum("race [first(), second()]", { variables });
		expect(expression.type.toString()).toBe("integer|string");
		let finished = false;
		const first = async () => {
			await setImmediate();
			finished = true;
			throw new Error("late failure");
		};
		await expect(expression.evaluate({ first, second: () => Promise.resolve("two") })).resolves.toBe("two");
		expect(finished).toBe(false);
		await setImmediate();
		expect(finished).toBe(true);
	});

	it("rejects with the original error when a failure wins the race", async () => {
		const expression = new Affinirum("race [first(), second()]", { variables });
		const error = new Error("failure");
		await expect(expression.evaluate({ first: () => setImmediate(1n), second: () => Promise.reject(error) }))
			.rejects.toBe(error);
	});

	it.each(["all", "race"])("propagates control flow through %s without waiting for other branches", async (operator) => {
		const pending = { first: () => new Promise<never>(() => undefined) };
		for (const script of [
			`val stop=~>(){ ^^7 }; ${operator} [first(), stop()]; 0`,
			`~>(){ ${operator} [first(), ^7]; 0 }()`,
			`loop ${operator} [first(), exit]; 7`,
			`var i=0; while i<1 loop { i+=1; ${operator} [first(), next]; ^^0 }; 7`,
		]) {
			await expect(new Affinirum(script, { variables }).evaluate(pending)).resolves.toBe(7n);
		}
	});

	it.each(["all", "race"])("treats %s as asynchronous even for synchronous operands", (operator) => {
		const source = `${operator} [1, 2]`;
		expect(new Affinirum(source).asynchronous).toBe(true);
		expect(() => new Affinirum(`->(){ ${source} }`)).toThrow(/asynchronous operation/);
	});

	it("supports nested operators, conditional expressions and empty all", async () => {
		const expression = new Affinirum("all [all [], race [1, 2], if true then 3 else 4]");
		await expect(expression.evaluate()).resolves.toEqual([[], 1n, 3n]);
	});

	it.each([
		"race []", "race [1 2]", "all [1, 2", "all(1,2)",
		"val x:[integer,string] = all [1, 2]",
		"val x:integer = race [1, 'two']",
	])("rejects invalid syntax or types in %s", (source) => {
		expect(() => new Affinirum(source)).toThrow();
	});
});
