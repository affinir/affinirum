import { Node } from "./Node.js";
import { FinalValue } from "./FinalNode.js";
import { JumpNode } from "./JumpNode.js";
import { ParserSpan } from "../ParserSpan.js";
import { Type } from "../Type.js";
import { Value } from "../Value.js";
import { CallFrame, ExecutionTimeout } from "../CallFrame.js";

export class ParallelNode extends Node {

	protected _type: Type;

	constructor(
		span: ParserSpan,
		protected _subnodes: Node[],
		protected readonly _race: boolean,
	) {
		super(span);
		if (_race && !_subnodes.length) {
			this.throwError("race requires at least one expression");
		}
		this._asynchronous = true;
		this._type = this._resultType();
	}

	override get type(): Type {
		return this._type;
	}

	protected _resultType(): Type {
		const types = this._subnodes.map((node) => node.type);
		if (this._race) {
			return Type.union(...types);
		}
		return types.some((type) => type.isNever) ? Type.Never : Type.arrayType(types);
	}

	override compile(type = Type.Any): Node {
		this._subnodes = this._subnodes.map((node, i) =>
			node.compile(this._race ? type : type.arrayAtomValType(i))
		);
		this._type = this._resultType();
		return super.compile(type);
	}

	override evaluate(): never {
		throw new Error("asynchronous evaluation required");
	}

	override async evaluateAsync(frame: CallFrame): Promise<Value> {
		const tasks = this._subnodes.map(async (node) =>
			node.asynchronous ? node.evaluateAsync(frame) : node.evaluate(frame)
		);
		if (this._race) {
			return Promise.race(tasks);
		}
		const errors: unknown[] = [];
		const values = await Promise.all(tasks.map((task, i) => task.catch((error: unknown) => {
			if (error instanceof FinalValue || error instanceof JumpNode || error instanceof ExecutionTimeout) {
				throw error;
			}
			errors[i] = error;
			return undefined;
		})));
		if (errors.length) {
			throw new AggregateError(Object.values(errors), "one or more errors occurred");
		}
		return frame.define(values, this.type);
	}

	override toString(ident = 0): string {
		const subnodes = this._subnodes.map((node) => node.toString(ident + 1)).join("\n");
		return `${super.toString(ident)} ${this._race ? "race" : "all"} node:\n${subnodes}`;
	}

}
