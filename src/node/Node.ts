import { ParserSpan } from "../ParserSpan.js";
import { Type } from "../Type.js";
import { Value } from "../Value.js";
import { CallFrame } from "../CallFrame.js";

export abstract class Node extends ParserSpan {

	protected _asynchronous = false;

	constructor(span: ParserSpan) {
		super(span);
	}

	get type(): Type {
		return Type.Null;
	}

	compile(type = Type.Any): Node {
		if (!this.satisfies(type)) {
			this._throwTypeError(type);
		}
		return this;
	}

	abstract evaluate(frame: CallFrame): Value;

	evaluateAsync(_: CallFrame): Promise<Value> {
		throw new Error("asynchronous evaluation not available");
	}

	satisfies(type: Type): boolean {
		return type.accepts(this.type);
	}

	get asynchronous(): boolean {
		return this._asynchronous;
	}

	get constant(): boolean {
		return false;
	}

	toString(ident: number = 0): string {
		return "  ".repeat(ident) + `[${this._start}:${this._end}] <${this.type}>`;
	}

	protected _throwTypeError(type: Type): never {
		return this.throwError(`type ${this.type} mismatch with expected type ${type}`);
	}

}
