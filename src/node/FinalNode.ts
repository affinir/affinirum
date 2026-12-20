import { Node } from "./Node.js";
import { ParserSpan } from "../ParserSpan.js";
import { Value } from "../Value.js";
import { Type } from "../Type.js";
import { CallFrame } from "../CallFrame.js";

export class FinalValue {
	constructor(readonly level: "result" | "return", readonly value: Value) {}
}

export class FinalNode extends Node {

	protected readonly _level: "result" | "return";
	protected _subnode: Node;
	protected readonly _type: Type;

	constructor(
		span: ParserSpan,
		level: "result" | "return",
		subnode: Node,
		type: Type,
	) {
		super(span);
		this._level = level;
		this._subnode = subnode;
		this._type = type;
	}

	get valueType() {
		return this._subnode.type;
	}

	override get type(): Type {
		return Type.Never;
	}

	override compile(): Node {
		this._subnode = this._subnode.compile(this._type);
		this._asynchronous = this._subnode.asynchronous;
		return this;
	}

	override evaluate(frame: CallFrame): Value {
		throw new FinalValue(this._level, this._subnode.evaluate(frame));
	}

	override async evaluateAsync(frame: CallFrame): Promise<Value> {
		const value = this._subnode.asynchronous ? await this._subnode.evaluateAsync(frame) : this._subnode.evaluate(frame);
		throw new FinalValue(this._level, value);
	}

	override toString(ident: number = 0): string {
		return `${super.toString(ident)} ${this._level} node subnode:\n${this._subnode.toString(ident + 1)}`;
	}

}
