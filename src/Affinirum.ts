import { Type } from "./Type.js";
import { Value, normalize } from "./Value.js";
import { Constant } from "./Constant.js";
import { LocalVariable, InputVariable } from "./Variable.js";
import { CallFrame } from "./CallFrame.js";
import { ParserState, keywords } from "./ParserState.js";
import { LexicalScope } from "./LexicalScope.js";
import { TypeParser } from "./TypeParser.js";
import { Node } from "./node/Node.js";
import { ArrayNode } from "./node/ArrayNode.js";
import { AssignmentNode } from "./node/AssignmentNode.js";
import { AssignableNode } from "./node/AssignableNode.js";
import { AccessNode } from "./node/AccessNode.js";
import { BlockNode } from "./node/BlockNode.js";
import { CallNode } from "./node/CallNode.js";
import { CastNode } from "./node/CastNode.js";
import { ConstantNode } from "./node/ConstantNode.js";
import { FunctionNode } from "./node/FunctionNode.js";
import { TernaryNode } from "./node/TernaryNode.js";
import { MatchNode } from "./node/MatchNode.js";
import { ParallelNode } from "./node/ParallelNode.js";
import { LoopNode } from "./node/LoopNode.js";
import { JumpNode } from "./node/JumpNode.js";
import { FinalNode, FinalValue } from "./node/FinalNode.js";
import { ObjectNode } from "./node/ObjectNode.js";
import { VariableNode } from "./node/VariableNode.js";
import { constants } from "./dictionary/Constants.js";
import { functions } from "./dictionary/Functions.js";
import { funcNot } from "./native/Boolean.js";
import { funcNegate } from "./native/Number.js";
import { parseAN, formatAN } from "./native/notation/AN.js"

export class Affinirum {

	static readonly keywords = [...keywords, ...constants.map((c) => c[0])];
	protected readonly _script: string;
	protected readonly _strict: boolean;
	protected readonly _timeout: number;
	protected readonly _root: Node;
	protected readonly _type: Type;
	protected readonly _localVariables: LocalVariable[];
	protected readonly _inputVariables = new Map<string, InputVariable>();
	protected readonly _inputTypes = new Map<string, Type>();
	protected readonly _globalConstants = new Map<string, Record<string, Constant>>(constants);
	protected readonly _methodFunctions = new Map<string, Constant>(functions);
	protected readonly _typeParser = new TypeParser();
	protected _results: FinalNode[] = [];

	/**
		Creates compiled expression. Any parsed identifier not recognized as a constant or a function will be compiled as a variable.
		@param script Math expression to compile.
		@param config Optional expected type, strict mode, default evaluation timeout in milliseconds, and variable types.
			If expected type is provided then expression return type is matched against it.
			If strict mode is set then undeclared variables will not be allowed in expression.
			The default timeout is zero, which disables the timeout.
	*/
	constructor(script: string, config?: {
		type?: Type,
		strict?: boolean,
		timeout?: number,
		variables?: Record<string, Type>,
	}) {
		this._script = script;
		const scope = new LexicalScope(undefined, undefined, config?.type);
		this._type = scope.type;
		this._strict = config?.strict ?? false;
		this._timeout = !config?.timeout || config.timeout < 0 ? 0 : config.timeout;
		if (config?.variables) {
			for (const [vname, vtype] of Object.entries(config.variables)) {
				this._inputTypes.set(vname, vtype);
			}
		}
		const state = new ParserState(this._script);
		this._root = this._list(state.next(), scope);
		if (!state.isEnded) {
			state.throwError("unexpected expression token or expression end");
		}
		this._root = this._root.compile(scope.type);
		this._localVariables = Array.from(scope.variables());
	}

	/**
		Returns original script text.
	*/
	get script(): String {
		return this._script;
	}

	/**
		Returns compiled expression return value type.
	*/
	get type(): Type {
		return Type.union(this._root.type, ...this._results.map((i) => i.valueType));
	}

	/**
		Returns whether evaluating the compiled script may involve an asynchronous operation.
	*/
	get asynchronous(): boolean {
		return this._root.asynchronous;
	}

	/**
		Returns string representing parsed node tree structure.
		@returns Parsed expression string.
	*/
	toString() {
		return this._root.toString();
	}

	/**
		Returns the configured or inferred type of each referenced input variable.
	*/
	variables(): Record<string, Type> {
		const types: Record<string, Type> = Object.create(null);
		for (const [name, variable] of this._inputVariables) {
			types[name] = variable.type;
		}
		return types;
	}

	/**
		Evaluates the compiled expression and always returns a promise.
		@param values Values for the expression's input variables. Omitted when there are no input variables.
		@param timeout Evaluation timeout in milliseconds. Omitted or non-positive values use the configured default.
		@returns A promise that resolves to the result or rejects if evaluation fails.
	*/
	async evaluate(values?: Record<string, Value>, timeout?: number): Promise<Value> {
		const timer = timeout && timeout >= 0
			? timeout
			: this._timeout;
		const stop = timer ? new Date(new Date().getTime() + timer) : undefined;
		const frame = new CallFrame(stop, this._localVariables);
		try {
			const normalized = new WeakMap<object, Value>();
			for (const [name, variable] of this._inputVariables) {
				if (!values || !Object.hasOwn(values, name)) {
					variable.span.throwError(`undefined variable ${name}:\n`);
				}
				const value = normalize(values?.[name] ?? undefined, normalized);
				if (!variable.type.acceptsValue(value)) {
					variable.span.throwError(`unexpected type ${Type.of(value)} for variable ${name} of type ${variable.type}:\n`);
				}
				frame.add(variable, value);
			}
			return (this.asynchronous ? await this._root.evaluateAsync(frame) : this._root.evaluate(frame)) ?? undefined;
		}
		catch (e) {
			if (e instanceof FinalValue) {
				if (e.level === "result") {
					return e.value ?? undefined;
				}
				else {
					throw this._root.throwError(`unexpected ${e.level} return`);
				}
			}
			throw e as Error;
		}
	}

	/** Parses an Affinirum Notation string into a JavaScript value.
		@param value Affinirum Notation string to parse.
		@returns The parsed value.
		@throws If string is not a valid Affinirum Notation string.
	*/
	static parse(value: string | undefined): Value {
		return parseAN(value);
	}

	/** Formats a JavaScript value as an Affinirum Notation string.
		@param value Value to format. Null and undefined are formatted as the AN literal null.
		@param whitespace Optional whitespace used for each indentation level.
		@returns Affinirum Notation formatted string.
	*/
	static format(value: Value, whitespace?: string): string {
		return formatAN(value, whitespace);
	}

	protected _list(state: ParserState, scope: LexicalScope): Node {
		const span = state.start();
		const subnodes: Node[] = [];
		while (!state.isEnded) {
			subnodes.push(this._declaration(state, scope));
			if (!state.equals(";")) {
				break;
			}
			else {
				state.next();
			}
		}
		return new BlockNode(span.end(state), subnodes);
	}

	protected _declaration(state: ParserState, scope: LexicalScope): Node {
		if (!state.equals("var", "val")) {
			return this._unit(state, scope);
		}
		const assignable = state.equals("var");
		if (!state.next().isIdentifier || this._globalConstants.has(state.identifier)) {
			state.throwError("missing variable name");
		}
		const identifier = state.identifier;
		if (scope.has(identifier)) {
			state.throwError(`illegal redefinition of variable ${identifier}`);
		}
		const span = state.start();
		let type: Type | undefined;
		if (state.next().equals(":")) {
			type = this._typeParser.parse(state.next());
		}
		const variable = new LocalVariable(type, assignable);
		scope.set(identifier, variable);
		if (state.isAssignment) {
			if (state.isConstant) {
				state.throwError(`illegal assignment operator with variable ${identifier}`);
			}
			const subnode = this._unit(state.next(), scope);
			if (subnode instanceof FunctionNode) {
				variable.declare(subnode.type);
			}
			const node = new VariableNode(span, variable, true);
			return new AssignmentNode(span, node, subnode);
		}
		else if (type && !type.isOptional) {
			state.throwError(`variable ${identifier} of type ${type} requires initial value`);
		}
		return new VariableNode(span, variable);
	}

	protected _unit(state: ParserState, scope: LexicalScope): Node {
		return this._coalescence(state, scope);
	}

	protected _coalescence(state: ParserState, scope: LexicalScope): Node {
		let node = this._disjunction(state, scope);
		while (state.equals("?:")) {
			const fnode = new ConstantNode(state, state.constant);
			node = new CallNode(fnode, fnode, [node, this._disjunction(state.next(), scope)]);
		}
		return node;
	}

	protected _disjunction(state: ParserState, scope: LexicalScope): Node {
		let node = this._conjunction(state, scope);
		while (state.equals("|", "or")) {
			const fnode = new ConstantNode(state, state.constant);
			node = new CallNode(fnode, fnode, [node, this._conjunction(state.next(), scope)]);
		}
		return node;
	}

	protected _conjunction(state: ParserState, scope: LexicalScope): Node {
		let node = this._negation(state, scope);
		while (state.equals("&", "and")) {
			const fnode = new ConstantNode(state, state.constant);
			node = new CallNode(fnode, fnode, [node, this._negation(state.next(), scope)]);
		}
		return node;
	}

	protected _negation(state: ParserState, scope: LexicalScope): Node {
		const span = state.start();
		let negate = false;
		while (state.equals("!", "not")) {
			negate = !negate;
			span.end(state);
			state.next();
		}
		let node = this._comparison(state, scope);
		if (negate) {
			const fnode = new ConstantNode(span, funcNot);
			node = new CallNode(span, fnode, [node]);
		}
		return node;
	}

	protected _comparison(state: ParserState, scope: LexicalScope): Node {
		let node = this._range(state, scope);
		while (state.equals(">", "<", ">=", "<=", "==", "!=")) {
			const fnode = new ConstantNode(state, state.constant);
			node = new CallNode(fnode, fnode, [node, this._range(state.next(), scope)]);
		}
		return node;
	}

	protected _range(state: ParserState, scope: LexicalScope): Node {
		let node = this._aggregate(state, scope);
		if (state.equals("..")) {
			const fnode = new ConstantNode(state, state.constant);
			node = new CallNode(fnode, fnode, [node, this._aggregate(state.next(), scope)]);
		}
		return node;
	}

	protected _aggregate(state: ParserState, scope: LexicalScope): Node {
		let node = this._product(state, scope);
		while (state.equals("+", "-")) {
			const fnode = new ConstantNode(state, state.constant);
			node = new CallNode(fnode, fnode, [node, this._product(state.next(), scope)]);
		}
		return node;
	}

	protected _product(state: ParserState, scope: LexicalScope): Node {
		let node = this._signum(state, scope);
		while (state.equals("*", "/", "%")) {
			const fnode = new ConstantNode(state, state.constant);
			node = new CallNode(fnode, fnode, [node, this._signum(state.next(), scope)]);
		}
		return node;
	}

	protected _signum(state: ParserState, scope: LexicalScope): Node {
		const span = state.start();
		let negate = false;
		while (state.equals("+", "-")) {
			if (state.equals("-")) {
				negate = !negate;
			}
			span.end(state);
			state.next();
		}
		let node = this._factor(state, scope);
		if (negate) {
			const fnode = new ConstantNode(span, funcNegate);
			node = new CallNode(span, fnode, [node]);
		}
		return node;
	}

	protected _factor(state: ParserState, scope: LexicalScope): Node {
		let node = this._postfix(state, scope);
		while (state.equals("**")) {
			const fnode = new ConstantNode(state, state.constant);
			node = new CallNode(fnode, fnode, [node, this._postfix(state.next(), scope)]);
		}
		return node;
	}

	protected _postfix(state: ParserState, scope: LexicalScope): Node {
		const span = state.start();
		let node = this._term(state, scope);
		while (state.equals(".", ".?", "?.", "?.?", "(", "[", "?[")) {
			if (state.equals(".", ".?", "?.", "?.?")) { // index access or existence check operator
				const access = state.equals(".", "?.");
				const optional = state.equals("?.");
				const operator = state.constant;
				if (state.next().isLiteral && (typeof state.literal.value === "string" || typeof state.literal.value === "bigint")) {
					const inode = new ConstantNode(state, new Constant(state.literal.value));
					node = access
						? new AccessNode(span.end(state), node, inode, operator)
						: new CallNode(span, new ConstantNode(span.end(state), operator), [node, inode]);
					state.next();
				}
				else if (state.isIdentifier) {
					const func = access ? this._methodFunctions.get(state.identifier) : undefined;
					if (func) {
						span.end(state);
						if (state.next().equals("(")) {
							const subnodes: Node[] = [node];
							while (!state.next().equals(")")) {
								subnodes.push(this._unit(state, scope));
								if (!state.equals(",")) {
									break;
								}
							}
							const fnode = new ConstantNode(span.end(state), func);
							node = new CallNode(span, fnode, subnodes, optional);
							state.closeParentheses();
							state.next();
						}
						else {
							const fnode = new ConstantNode(span, func);
							node = new CallNode(span, fnode, [node], optional);
						}
					}
					else {
						const inode = new ConstantNode(state, new Constant(state.identifier));
						node = access
							? new AccessNode(span.end(state), node, inode, operator)
							: new CallNode(span, new ConstantNode(span.end(state), operator), [node, inode]);
						state.next();
					}
				}
				else {
					state.throwError("missing array index or object key");
				}
			}
			else if (state.equals("[", "?[")) { // access operator
				const operator = state.constant;
				const inode = this._unit(state.next(), scope);
				state.closeBrackets();
				span.end(state);
				state.next();
				node = new AccessNode(span, node, inode, operator);
			}
			else if (state.equals("(")) { // function call
				const subnodes: Node[] = [];
				while (!state.next().equals(")")) {
					subnodes.push(this._unit(state, scope));
					if (!state.equals(",")) {
						break;
					}
				}
				state.closeParentheses();
				span.end(state);
				state.next();
				node = new CallNode(span, node, subnodes);
			}
		}
		if (state.isAssignment) {
			if (!(node instanceof AssignableNode) || !node.assignable) {
				state.throwError("illegal re-assignment");
			}
			const operator = state.isConstant ? state.constant : undefined;
			const subnode = this._unit(state.next(), scope);
			return new AssignmentNode(span, node, subnode, operator);
		}
		return node;
	}

	protected _term(state: ParserState, scope: LexicalScope): Node {
		if (state.isLiteral) { // literal constant
			const span = state.start();
			const constant = new Constant(state.literal.value);
			state.next();
			return new ConstantNode(span, constant);
		}
		else if (state.isIdentifier) { // constant or variable identifier
			return this._identifier(state, scope);
		}
		else if (state.equals("{")) {
			return this._block(state, scope);
		}
		else if (state.equals("}")) {
			state.throwError("unexpected closing braces");
		}
		else if (state.equals("(")) { // grouping or type cast
			const span = state.start();
			let node = this._unit(state.next(), scope);
			if (state.equals(":")) {
				const type = this._typeParser.parse(state.next());
				node = new CastNode(span.end(state), node, type);
			}
			state.closeParentheses();
			state.next();
			return node;
		}
		else if (state.equals(")")) {
			state.throwError("unexpected closing parentheses");
		}
		else if (state.equals("[")) { // array or object composite
			return this._composite(state, scope);
		}
		else if (state.equals("]")) {
			state.throwError("unexpected closing brackets");
		}
		else if (state.equals("->", "~>")) {
			return this._function(state, scope);
		}
		else if (state.equals("^")) {
			if (!scope.retnodes) {
				state.throwError("unexpected ^ outside of a function");
			}
			const node = new FinalNode(state.start(), "return", this._unit(state.next(), scope), scope.type);
			scope.retnodes.push(node);
			return node;
		}
		else if (state.equals("^^")) {
			const node = new FinalNode(state.start(), "result", this._unit(state.next(), scope), this._type);
			this._results.push(node);
			return node;
		}
		else if (state.equals("var", "val")) {
			state.throwError("unexpected variable declaration");
		}
		else if (state.equals("if")) {
			return this._ternary(state, scope);
		}
		else if (state.equals("match")) {
			return this._match(state, scope);
		}
		else if (state.equals("all", "race")) {
			const span = state.start();
			const race = state.equals("race");
			const subnodes: Node[] = [];
			state.next().openBrackets();
			while (!state.next().equals("]")) {
				subnodes.push(this._unit(state, scope));
				if (!state.equals(",")) {
					break;
				}
			}
			state.closeBrackets();
			span.end(state);
			state.next();
			return new ParallelNode(span, subnodes, race);
		}
		else if (state.equals("while", "loop")) {
			return this._loop(state, scope);
		}
		else if (state.equals("exit", "next")) {
			const action = state.equals("exit") ? "exit" : "next";
			if (!scope.inLoop) {
				state.throwError(`unexpected ${action} outside of a loop`);
			}
			const node = new JumpNode(state, action);
			state.next();
			return node;
		}
		else if (state.isEnded) {
			state.throwError("unexpected end of expression");
		}
		state.throwError(`unexpected expression token '${state.text()}'`);
	}

	protected _identifier(state: ParserState, scope: LexicalScope): Node {
		const span = state.start();
		const constants = this._globalConstants.get(state.identifier);
		if (constants != null) {
			if (!state.next().equals(".")) {
				state.throwError("missing constant accessor operator");
			}
			if (!state.next().isIdentifier) {
				state.throwError("missing constant name");
			}
			const constant = constants[state.identifier];
			if (!constant) {
				state.throwError(`unknown constant ${state.identifier}`);
			}
			span.end(state);
			state.next();
			return new ConstantNode(span, constant);
		}
		let variable = scope.get(state.identifier) ?? this._inputVariables.get(state.identifier);
		if (variable == null) {
			const type = this._inputTypes.get(state.identifier);
			if (type == null && this._strict) {
				state.throwError(`undefined variable ${state.identifier} in strict mode`);
			}
			if (type?.isNever) {
				state.throwError(`input variable ${state.identifier} cannot have type never`);
			}
			variable = new InputVariable(type, span);
			this._inputVariables.set(state.identifier, variable);
		}
		state.next();
		return new VariableNode(span, variable);
	}

	protected _function(state: ParserState, scope: LexicalScope): Node {
		const span = state.start();
		const asynchronous = state.equals("~>");
		state.next().openParentheses();
		let variadic = false;
		const variables = new Map<string, LocalVariable>();
		while (!state.next().equals(")")) {
			if (!state.isIdentifier || this._globalConstants.has(state.identifier)) {
				state.throwError("missing function argument name");
			}
			const identifier = state.identifier;
			if (variables.has(identifier)) {
				state.throwError(`duplicate function argument name ${identifier}`);
			}
			if (scope.has(identifier)) {
				state.throwError(`variable ${identifier} redefinition`);
			}
			let argType: Type | undefined;
			if (state.next().equals(":")) {
				variadic = state.next().equals("...");
				if (variadic) {
					state.next();
				}
				if (!variadic || !state.equals(")")) {
					argType = this._typeParser.parse(state);
				}
				if (variadic) {
					argType = Type.arrayType(argType);
				}
			}
			const variable = new LocalVariable(argType, true);
			variables.set(identifier, variable);
			if (variadic) {
				break;
			}
			if (!state.equals(",")) {
				break;
			}
		}
		state.closeParentheses();
		const inferReturn = !state.next().equals(":");
		const returnType = inferReturn ? Type.Any : this._typeParser.parse(state.next());
		state.openBraces();
		state.next();
		const args = Array.from(variables.values());
		const subscope = scope.subscope(variables, returnType, true);
		const subnodes: Node[] = [];
		while (!state.equals("}")) {
			subnodes.push(this._declaration(state, subscope));
			if (!state.equals(";")) {
				break;
			}
			state.next();
		}
		state.closeBraces();
		span.end(state);
		state.next();
		const subnode = new BlockNode(span, subnodes);
		const functionType = Type.functionType([[returnType, args.map((v) => v.type), { asynchronous, variadic }]]);
		return new FunctionNode(span, subnode, [...subscope.variables()], args, functionType, inferReturn ? subscope.retnodes : undefined);
	}

	protected _block(state: ParserState, scope: LexicalScope): Node {
		const span = state.start();
		state.next();
		const subscope = scope.subscope();
		const subnodes: Node[] = [];
		while (!state.equals("}")) {
			subnodes.push(this._declaration(state, subscope));
			if (!state.equals(";")) {
				break;
			}
			state.next();
		}
		span.end(state);
		state.closeBraces();
		state.next();
		return new BlockNode(span, subnodes, [...subscope.variables()]);
	}

	protected _composite(state: ParserState, scope: LexicalScope): Node {
		const span = state.start();
		const subnodes: [number | Node, Node][] = [];
		let index = 0, colon = false, ellipsis = false;
		while (!state.next().equals("]")) {
			if (state.equals("...")) {
				if (ellipsis) {
					state.throwError("repeated ellipsis");
				}
				if (subnodes.length > 0) {
					state.throwError("ellipsis must appear at the beginning of an array or object literal");
				}
				ellipsis = true;
				state.next();
			}
			if (state.equals(":")) {
				colon = true;
				state.next();
				if (!ellipsis) {
					break;
				}
				if (!state.equals("never")) {
					state.throwError("missing never literal");
				}
			}
			if (subnodes.length === 0 && (ellipsis || colon) && state.equals("never")) {
				state.next().closeBrackets();
				span.end(state);
				state.next();
				return new ConstantNode(span, colon
					? new Constant(Object.create(null), Type.objectType(Type.Never))
					: new Constant([], Type.arrayType(Type.Never)));
			}
			const node = this._unit(state, scope);
			if (state.equals(":")) {
				colon = true;
				subnodes.push([node, this._unit(state.next(), scope)]);
			}
			else {
				subnodes.push([index++, node]);
			}
			if (!state.equals(",")) {
				break;
			}
		}
		span.end(state);
		state.closeBrackets();
		state.next();
		if (colon) {
			return new ObjectNode(span, subnodes.map(([k, v]) =>
				[typeof k === "number" ? new ConstantNode(v, new Constant(String(k))) : k, v] as const
			), ellipsis);
		}
		return new ArrayNode(span, subnodes.map(([, v]) => v), ellipsis);
	}

	protected _ternary(state: ParserState, scope: LexicalScope): Node {
		const span = state.start();
		const cnode = this._unit(state.next(), scope);
		span.end(state);
		if (!state.equals("then")) {
			state.throwError("expected 'then' after if condition");
		}
		const tnode = this._unit(state.next(), scope);
		const enode = state.equals("else")
			? this._unit(state.next(), scope)
			: undefined;
		return new TernaryNode(span, cnode, tnode, enode);
	}

	protected _match(state: ParserState, scope: LexicalScope): Node {
		const span = state.start();
		const mnode = this._unit(state.next(), scope);
		if (!state.equals("when", "else")) {
			state.throwError("expected 'when' or 'else' after match subject");
		}
		const cases: [Node, Node][] = [];
		while (state.equals("when")) {
			const key = this._unit(state.next(), scope);
			if (!state.equals("then")) {
				state.throwError("expected 'then' after when key");
			}
			const body = this._unit(state.next(), scope);
			cases.push([key, body]);
			span.end(body);
		}
		let enode: Node | undefined;
		if (state.equals("else")) {
			enode = this._unit(state.next(), scope);
			span.end(enode);
		}
		return new MatchNode(span, mnode, cases, enode);
	}

	protected _loop(state: ParserState, scope: LexicalScope): Node {
		const span = state.start();
		const wnode = state.equals("while") ? this._unit(state.next(), scope) : undefined;
		if (wnode && !state.equals("loop")) {
			state.throwError("expected 'loop' after while condition");
		}
		const inLoop = scope.inLoop;
		scope.inLoop = true;
		const subnode = this._unit(state.next(), scope);
		scope.inLoop = inLoop;
		const unode = state.equals("until")
			? this._unit(state.next(), scope)
			: undefined;
		return new LoopNode(span, subnode, wnode, unode);
	}

}
