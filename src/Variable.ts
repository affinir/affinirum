import { ParserSpan } from "./ParserSpan.js";
import { Type } from "./Type.js";

export abstract class Variable {

	protected _type: Type | undefined;
	readonly declared: boolean;

	constructor(type: Type | undefined) {
		this._type = type;
		this.declared = Boolean(type);
	}

	get type() {
		return this._type ?? Type.Any;
	}

	abstract declare(type: Type): void;

}

export class LocalVariable extends Variable {

	protected readonly _assignable: boolean;

	constructor(type: Type | undefined, assignable: boolean) {
		super(type);
		this._assignable = assignable;
	}

	override declare(type: Type) {
		if (!this.declared) {
			this._type = type;
		}
	}

	get assignable() {
		return this._assignable;
	}

}

export class InputVariable extends Variable {

	protected _span: ParserSpan;

	constructor(type: Type | undefined, span: ParserSpan) {
		super(type);
		this._span = span;
	}

	override declare(type: Type): void {
		if (!this.declared) {
			this._type = this._type ? Type.union(this._type, type) : type;
		}
	}

	get span() {
		return this._span;
	}

}
