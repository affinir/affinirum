import { Node } from "./Node.js";
import { InvocationNode } from "./InvocationNode.js";
import { AssignableNode } from "./AssignableNode.js";
import { Constant } from "../Constant.js";
import { ParserSpan } from "../ParserSpan.js";
import { Value } from "../Value.js";
import { Type } from "../Type.js";
import { CallFrame } from "../CallFrame.js";
import { funcAnd, funcOr } from "../native/Boolean.js";

export class AssignmentNode extends InvocationNode {

	protected _anode: AssignableNode;
	protected _subnode: Node;
	protected readonly _operator?: Constant;
	private _type?: Type;

	constructor(
		span: ParserSpan,
		anode: AssignableNode,
		subnode: Node,
		operator?: Constant,
	) {
		super(span);
		this._anode = anode;
		this._subnode = subnode;
		this._operator = operator;
	}

	override get type(): Type {
		const valType = this._type ?? this._operator?.type.functionAtomRetType() ?? this._subnode.type;
		const resultType = this._anode.reduceAssignmentType(valType) ?? this._anode.type;
		return this._anode.optionalAssignment ? resultType.toOptional() : resultType;
	}

	override satisfies(type: Type): boolean {
		return super.satisfies(type) &&
			(this._operator !== undefined || !type.accepts(this._subnode.type) || this._subnode.satisfies(type));
	}

	override compile(type = Type.Any): Node {
		if (this._operator) {
			// Resolve the target type before checking it as the operator's first operand.
			this._anode = this._anode.compileAssignment(Type.Any);
			const args = [this._anode, this._subnode];
			this._type = this.compileArguments(this._operator.type, args, 1);
			this._subnode = args[1];
		}
		else {
			this._subnode = this._subnode.compile(type);
		}
		this._anode = this._anode.compileAssignment(this._type ?? this._subnode.type);
		this._asynchronous = this._operator?.type.isAsynchronousFunction || this._anode.asynchronous || this._subnode.asynchronous;
		return super.compile(type);
	}

	override evaluate(frame: CallFrame): Value {
		const resolver = this._anode.resolver(frame);
		if (!resolver) {
			return undefined;
		}
		if (!this._operator) {
			return resolver.set(this._subnode.evaluate(frame));
		}
		const value = resolver.get();
		if (resolver.type && !resolver.type.acceptsValue(value)) {
			this._anode.throwError(`indexed value mismatch with expected type ${resolver.type}`);
		}
		const operation = this._operator.value as (left: Value, right: Value) => Value;
		if (operation === funcAnd.value && value === false ||
			operation === funcOr.value && value === true) {
			return value;
		}
		const result = operation(value, this._subnode.evaluate(frame));
		return resolver.set(frame.define(result, this._type ?? Type.Any));
	}

	override async evaluateAsync(frame: CallFrame): Promise<Value> {
		const resolver = this._anode.asynchronous ? await this._anode.resolverAsync(frame) : this._anode.resolver(frame);
		if (!resolver) {
			return undefined;
		}
		if (!this._operator) {
			return resolver.set(this._subnode.asynchronous ? await this._subnode.evaluateAsync(frame) : this._subnode.evaluate(frame));
		}
		const value = resolver.get();
		if (resolver.type && !resolver.type.acceptsValue(value)) {
			this._anode.throwError(`indexed value mismatch with expected type ${resolver.type}`);
		}
		const operation = this._operator.value as (left: Value, right: Value) => Value | Promise<Value>;
		if (operation === funcAnd.value && value === false ||
			operation === funcOr.value && value === true) {
			return value;
		}
		const right = this._subnode.asynchronous ? await this._subnode.evaluateAsync(frame) : this._subnode.evaluate(frame);
		const result = operation(value, right);
		return resolver.set(frame.define(result instanceof Promise ? await result : result, this._type ?? Type.Any));
	}

	override toString(ident: number = 0): string {
		return `${super.toString(ident)} assignment node anode:\n${this._anode.toString(ident + 1)}\n`
			+ `${super.toString(ident)} assignment node subnode:\n${this._subnode.toString(ident + 1)}`;
	}

}
