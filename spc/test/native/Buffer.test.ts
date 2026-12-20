import { Affinirum, Type } from "../../../src/index.js";
import { runAffinirumTests } from "../../util/AffinirumTest.js";

describe("Buffer function test", () => {
	it("reads a byte by position and returns undefined for a numeric receiver", async () => {
		const script = new Affinirum("a.ByteAt(b)", { variables: { a: Type.Any } });
		const a = Uint8Array.of(0x10, 0xff).buffer;
		expect(await script.evaluate({ a, b: 0n })).toStrictEqual(Uint8Array.of(0x10).buffer);
		expect(await script.evaluate({ a, b: -1n })).toStrictEqual(Uint8Array.of(0xff).buffer);
		expect(await script.evaluate({ a, b: 2n })).toBeUndefined();
		expect(await script.evaluate({ a: 42, b: 0n })).toBeUndefined();
	});

	runAffinirumTests([
		{
			script: "Buffer.Parse(v).Format()",
			cases: [
				{ values: { v: "ff0001" }, result: "ff0001" },
				{ values: { v: "AAAA" }, result: "aaaa" },
				{ values: { v: "0" }, result: "00" },
			],
		},
		{
			script: "Buffer.Parse(v)",
			cases: [
				{ values: { v: undefined }, result: undefined },
				{ values: { v: null }, result: undefined },
			],
		},
		{
			script: "Buffer.Parse(v).Format(f)",
			cases: [
				{ values: { v: "ff00", f: "hex" }, result: "ff00" },
				{ values: { v: "ff00", f: "base64" }, result: "/wA=" },
			],
		},
		{
			script: "(Buffer.Parse(v)?:``).Length",
			cases: [
				{ values: { v: "" }, result: 0n },
				{ values: { v: "abcd" }, result: 2n },
			],
		},
		{
			script: "Buffer.Random(c).Length",
			cases: [
				{ values: { c: -1n }, result: 0n },
				{ values: { c: 0n }, result: 0n },
				{ values: { c: 8n }, result: 8n },
			],
		},
	]);
});
