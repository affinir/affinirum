import { Affinirum, Value } from "../../src/index.js";
import { formatJSON } from "../../src/native/notation/JSON.js";

export interface AffinirumTest {
	script: string;
	cases: {
		values?: Record<string, Value>,
		result: Value
	}[];
}

export const runAffinirumTests = (tests: AffinirumTest[]) => {
	tests.forEach(({ script, cases }) => {
		const evaluation = cases.length > 1 ? ` ${cases.length} cases` : "";
		it(`compiles script '${script}' and evaluates${evaluation}`, async () => {
			let affinirum: Affinirum;
			try {
				affinirum = new Affinirum(script);
			}
			catch (err) {
				throw new Error(`compilation error\n${(err as Error).message}`, { cause: err });
			}
			const failures: string[] = [];
			for (const { values, result } of cases) {
				try {
					const value = await affinirum.evaluate(values);
					if (value !== result) {
						failures.push(`arguments ${formatJSON(values)}\nvalue ${formatJSON(value)} not matching expectation ${formatJSON(result)}`);
					}
				}
				catch (err) {
					failures.push(`arguments ${formatJSON(values)}\nevaluation error\n${(err as Error).message}`);
				}
			}
			if (failures.length) {
				throw new Error(`${failures.length}\n\n${failures.join("\n\n")}`);
			}
		});
	});
};
