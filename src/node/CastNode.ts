import { Node } from "./Node.js";
import { ParserSpan } from "../ParserSpan.js";
import { Type } from "../Type.js";
import { Value } from "../Value.js";
import { CallFrame } from "../CallFrame.js";

export class CastNode extends Node {

	protected _subnode: Node;
	protected readonly _type: Type;

	constructor(
		span: ParserSpan,
		subnode: Node,
		type: Type,
	) {
		super(span);
		this._subnode = subnode;
		this._type = type;
	}

	override get type(): Type {
		return this._subnode.type.isNever ? Type.Never : this._type;
	}

	override compile(type = Type.Any): Node {
		this._subnode = this._subnode.compile(Type.Any);
		const source = this._subnode.type;
		if (source.isNever) {
			this._subnode.throwError("cast operand must produce a value");
		}
		const functionType = source.isAny ? undefined : source.reduce(Type.Function);
		if (!source.intersects(this._type) ||
			functionType && this._type.intersects(Type.Function) && !this._type.accepts(functionType)) {
			this.throwError(`cannot cast type ${source} to type ${this._type}`);
		}
		this._asynchronous = this._subnode.asynchronous;
		return super.compile(type);
	}

	override evaluate(frame: CallFrame): Value {
		const value = this._subnode.evaluate(frame);
		if (!this._type.acceptsValue(value)) {
			this.throwError(`cannot cast value of type ${Type.of(value)} to type ${this._type}`);
		}
		return value;
	}

	override async evaluateAsync(frame: CallFrame): Promise<Value> {
		const value = this._subnode.asynchronous ? await this._subnode.evaluateAsync(frame) : this._subnode.evaluate(frame);
		if (!this._type.acceptsValue(value)) {
			this.throwError(`cannot cast value of type ${Type.of(value)} to type ${this._type}`);
		}
		return value;
	}

	override get constant(): boolean {
		return this._subnode.constant;
	}

	override toString(ident: number = 0): string {
		return `${super.toString(ident)} cast node target type ${this._type}:\n${this._subnode.toString(ident + 1)}`;
	}

}
