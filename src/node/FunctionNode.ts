import { Node } from "./Node.js";
import { ParserSpan } from "../ParserSpan.js";
import { Variable } from "../Variable.js";
import { Type } from "../Type.js";
import { Value } from "../Value.js";
import { CallFrame } from "../CallFrame.js";
import { FinalNode, FinalValue } from "./FinalNode.js";

export class FunctionNode extends Node {

	protected _subnode: Node;
	protected readonly _variables: readonly Variable[];
	protected readonly _arguments: readonly Variable[];
	protected _type: Type;
	protected readonly _retnodes?: readonly FinalNode[];

	constructor(
		span: ParserSpan,
		subnode: Node,
		variables: readonly Variable[],
		args: readonly Variable[],
		type: Type,
		retnodes?: readonly FinalNode[],
	) {
		super(span);
		this._subnode = subnode;
		this._arguments = args;
		this._variables = variables;
		this._type = type;
		this._retnodes = retnodes;
	}

	override get type(): Type {
		return this._type;
	}

	override compile(type = Type.Any): Node {
		const [[retType, argTypes, options]] = this._type.functionSignatures();
		this._subnode = this._subnode.compile(retType);
		if (!this._type.isAsynchronousFunction && this._subnode.asynchronous) {
			this.throwError("asynchronous operation in synchronous function");
		}
		if (this._retnodes) {
			const inferred = Type.union(this._subnode.type, ...this._retnodes.map((node) => node.valueType));
			this._type = Type.functionType([[inferred, argTypes, options]]);
		}
		return super.compile(type);
	}

	override evaluate(frame: CallFrame): Value {
		const index = this._type.isVariadicFunction ? this._arguments.length - 1 : -1;
		if (this._type.isAsynchronousFunction) {
			return async (...values: Value[]): Promise<Value> => {
				frame.timer();
				const subframe = frame.subframe(this._variables);
				try {
					this._arguments.forEach((arg, ix) => {
						subframe.set(arg, ix === index ? values.slice(ix) : values[ix]);
					});
					if (!this._subnode.asynchronous) {
						return this._subnode.evaluate(subframe);
					}
					await Promise.resolve();
					return await this._subnode.evaluateAsync(subframe);
				}
				catch (e) {
					if (e instanceof FinalValue && e.level === "return") {
						return e.value;
					}
					throw e;
				}
			};
		}
		return (...values: Value[]): Value => {
			frame.timer();
			const subframe = frame.subframe(this._variables);
			try {
				this._arguments.forEach((arg, ix) => {
					subframe.set(arg, ix === index ? values.slice(ix) : values[ix]);
				});
				return this._subnode.evaluate(subframe);
			}
			catch (e) {
				if (e instanceof FinalValue && e.level === "return") {
					return e.value;
				}
				throw e;
			}
		};
	}

	override toString(ident: number = 0): string {
		return `${super.toString(ident)} function node subnode:\n`
			+ this._subnode.toString(ident + 1);
	}

}
