import { jest } from "@jest/globals";
import { Affinirum, Type, Value } from "../../src/index.js";

describe("Execution timeout", () => {
	const variables = { advance: Type.functionType([[Type.Integer, []]]) };
	const advance = () => {
		jest.setSystemTime(11);
		return 7n;
	};
	const factory = "val make=->():->():integer{} { ->():integer { 7}};";

	beforeEach(() => {
		jest.useFakeTimers({ now: 0 });
	});

	afterEach(() => {
		jest.useRealTimers();
	});

	it("checks the next loop condition against the outer evaluation's deadline", async () => {
		const inner = new Affinirum("1", { timeout: 100 });
		const outer = new Affinirum("while condition() loop {next}", {
			timeout: 10,
			variables: { condition: Type.functionType([[Type.Boolean, []]]) },
		});
		const results: Promise<Value>[] = [];
		const condition = () => {
			results.push(inner.evaluate());
			advance();
			return results.length === 1;
		};
		await expect(outer.evaluate({ condition })).rejects.toThrow("execution timeout");
		expect(await Promise.all(results)).toEqual([1n]);
		expect(await new Affinirum("while false loop {0};1").evaluate()).toBe(1n);
	});

	it("checks the shared deadline when invoking a script function from a child frame", async () => {
		const expression = new Affinirum(factory + "val run=make();advance();run()", { timeout: 10, variables });
		await expect(expression.evaluate({ advance })).rejects.toThrow("execution timeout");
	});

	it("keeps the deadline active while waiting for a host procedure", async () => {
		const expression = new Affinirum(factory + "val run=make();advance();run()", {
			timeout: 10,
			variables: { advance: Type.functionType([[Type.Integer, [], { asynchronous: true }]]) },
		});
		await expect(expression.evaluate({ advance: () => Promise.resolve().then(advance) })).rejects.toThrow("execution timeout");
	});

	it("keeps the deadline for a closure returned by evaluate", async () => {
		const expression = new Affinirum(factory + "make()", { timeout: 10 });
		const run = await expression.evaluate() as () => bigint;
		expect(run()).toBe(7n);
		advance();
		expect(run).toThrow("execution timeout");
	});

	it("propagates a timeout through all without aggregating it", async () => {
		const expression = new Affinirum("all { advance(), ->(){ 1 }() }", { timeout: 10, variables });
		await expect(expression.evaluate({ advance })).rejects.toThrow("execution timeout");
	});

	it("keeps the deadline for a losing race branch after evaluation finishes", async () => {
		const expression = new Affinirum("race { 1, { wait(); ->(){ record() }() } }", {
			timeout: 10,
			variables: { wait: Type.AsynchronousFunction, record: Type.SynchronousFunction },
		});
		const events: string[] = [];
		const wait = () => new Promise<void>((resolve) => setTimeout(resolve, 11)).then(() => events.push("wait"));
		const record = () => events.push("record");
		await expect(expression.evaluate({ wait, record })).resolves.toBe(1n);
		await jest.runAllTimersAsync();
		expect(events).toEqual(["wait"]);
	});

	it.each(["advance()", "^^advance()"])("returns a late result from %s", async (script) => {
		const expression = new Affinirum(script, { timeout: 10, variables });
		expect(await expression.evaluate({ advance })).toBe(7n);
	});
});
