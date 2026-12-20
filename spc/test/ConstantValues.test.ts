import { Affinirum, Value } from "../../src/index.js";
import { parseLiteralNumber } from "../../src/native/Number.js";
import { runAffinirumTests } from "../util/AffinirumTest.js";

describe("Constant value test", () => {
	it.each<[string, string, Value]>([
		["null", "null", undefined],
		["false", "boolean", false],
		["true", "boolean", true],
		["0", "integer", 0n],
		["if true then 1else 2", "integer", 1n],
		["1e2", "float", 100],
		["1e+2", "float", 100],
		["1e-2", "float", 0.01],
		["\"\"", "string", ""],
	])("infers the type and evaluates the literal %s", async (source, type, value) => {
		const expression = new Affinirum(source);
		expect(expression.type.toString()).toBe(type);
		expect(await expression.evaluate()).toBe(value);
	});

	it.each<[string, number | bigint, number]>([
		["1e", 1n, 1],
		["1e+", 1n, 1],
		["1e-", 1n, 1],
		["1.5e+x", 1.5, 3],
	])("leaves an incomplete exponent for the next token in %s", (source, expected, end) => {
		expect(parseLiteralNumber(source)).toEqual([expected, end]);
	});

	runAffinirumTests([
		{ script: "@2020-01-02T16:10.Year", cases: [{ result: 2020n }] },
		{ script: "@2020-01-02T16:10:10.120Z.Year(true)", cases: [{ result: 2020n }] },
		{ script: "@2020-01-02T16:10:10.120.Month", cases: [{ result: 1n }] },
		{ script: "@2020-01-02T16:10:10.120Z.Month(true)", cases: [{ result: 1n }] },
		{ script: "@2000-01-02 .MonthIndex", cases: [{ result: 0n }] },
		{ script: "@2000-01-02 03:04:05.999.MonthIndex", cases: [{ result: 0n }] },
		{ script: "@2000-01-02 03:04:05.999Z.MonthIndex(true)", cases: [{ result: 0n }] },
		{ script: "@2025-04-22 03:04:05.99.WeekdayIndex", cases: [{ result: 2n }] },
		{ script: "@2025-04-22 03:04:05.99Z.WeekdayIndex(true)", cases: [{ result: 2n }] },
		{ script: "@2025-04-22 03:04:05.99.Hour", cases: [{ result: 3n }] },
		{ script: "@2025-04-22 03:04:05.99Z.Hour(true)", cases: [{ result: 3n }] },
		{ script: "@2025-04-22 03:04:05.99.Minute", cases: [{ result: 4n }] },
		{ script: "@2025-04-22 03:04:05.99Z.Minute(true)", cases: [{ result: 4n }] },
		{ script: "Float.PositiveInfinity", cases: [{ result: Number.POSITIVE_INFINITY }] },
		{ script: "Float.NegativeInfinity", cases: [{ result: Number.NEGATIVE_INFINITY }] },
		{ script: "Float.Epsilon", cases: [{ result: Number.EPSILON }] },
		{ script: "Float.NAN.Boolean", cases: [{ result: false }] },
		{ script: "Float.NAN.Integer", cases: [{ result: 0n }] },
		{ script: "Float.PositiveInfinity.Integer", cases: [{ result: 0x7FFFFFFFFFFFFFFFn }] },
		{ script: "Float.NegativeInfinity.Integer", cases: [{ result: -0x8000000000000000n }] },
		{ script: "Float.Epsilon.Integer", cases: [{ result: 0n }] },
		{ script: "0.5", cases: [{ result: 0.5 }] },
		{ script: "-0.5", cases: [{ result: -0.5 }] },
		{ script: "+0.5", cases: [{ result: +0.5 }] },
		{ script: "0.434e+2", cases: [{ result: 43.4 }] },
		{ script: "0.434e2", cases: [{ result: 43.4 }] },
		{ script: "0.434e000002", cases: [{ result: 43.4 }] },
		{ script: "4.1e-1", cases: [{ result: 0.41 }] },
		{ script: "4.1e-01", cases: [{ result: 0.41 }] },
		{ script: "123", cases: [{ result: 123n }] },
		{ script: "100.Add(10)", cases: [{ result: 110n }] },
		{ script: "100.Multiply(10)", cases: [{ result: 1000n }] },
		{ script: "`0`.Format()", cases: [{ result: "00" }] },
		{ script: "`ffff`.Format", cases: [{ result: "ffff" }] },
		{ script: "`AAAA`.Format()", cases: [{ result: "aaaa" }] },
		{ script: "``.Format()", cases: [{ result: "" }] },
		{ script: "`ffff0001`.Slice(1).Format", cases: [{ result: "ff0001" }] },
		{ script: "\"0 \"", cases: [{ result: "0 " }] },
		{ script: "\"0\"+\"1\"+'2'", cases: [{ result: "012" }] },
		{ script: "([100,200,300][1]:integer)+([1,2,3][0]:integer)", cases: [{ result: 201n }] },
		{ script: "[0,1,2,3].Add([10,20,30,40])[5]", cases: [{ result: 20n }] },
		{ script: "Array.Join([[10]], [4], [12])[0][0]", cases: [{ result: 10n }] },
		{ script: "[1, 2, 3, 4].Add([5]).Reduce(func(total:integer,item:integer):integer { total+item},0)", cases: [{ result: 15n }] },
		{ script: "([0,1,2,3]+[10,20,30,40]).Reduce(func(total:integer,item:integer):integer { total+item},100)", cases: [{ result: 206n }] },
		{ script: "(([[[10]]][0]:[])[0]:[])[0]", cases: [{ result: 10n }] },
		{ script: "var a=[0,10,200,3000,40000]; (a[1]:integer) + a.At(2)", cases: [{ result: 210n }] },
		{ script: "[1,2,3,4].Reduce(\nfunc (a:i64, b : i64):integer { a.Subtract(b)}\n)", cases: [{ result: -8n }] },
	]);
	it("converts injected null values into undefined", async () => {
		const expression = new Affinirum("value");
		expect(await expression.evaluate({ value: null })).toBeUndefined();
	});
});
