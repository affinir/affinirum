import { Constant } from "../Constant.js";
import { Value } from "../Value.js";
import { Type } from "../Type.js";
import { equals } from "./Unknown.js";

const typePredicate = Type.functionType([[Type.Boolean, [Type.Any, Type.Integer, Type.Array]]]);
const typeItemFinder = Type.functionType([[Type.Any, [Type.Array, typePredicate]]]);
const typeIndexFinder = Type.functionType([[Type.OptionalInteger, [Type.Array, typePredicate]]]);
const typeConditionSet = Type.functionType([[Type.Boolean, [Type.Array, typePredicate]]]);
const typeArrayOperator = Type.functionType([[Type.Array, [Type.Array, Type.Array]]]);

export const funcFirst = new Constant(
	(value: Value[], predicate: (v: Value, i: bigint, a: Value[]) => boolean) =>
		value?.find((v, i, a) => predicate(v, BigInt(i), a)),
	typeItemFinder,
);

export const funcLast = new Constant(
	(value: Value[], predicate: (v: Value, i: bigint, a: Value[]) => boolean) => {
		if (value == null) {
			return undefined;
		}
		for (let i = value.length - 1; i >= 0; --i) {
			if (predicate(value[i], BigInt(i), value)) {
				return value[i];
			}
		}
		return undefined;
	},
	typeItemFinder,
);

export const funcFirstIndex = new Constant(
	(value: Value[], predicate: (v: Value, i: bigint, a: Value[]) => boolean) => {
		if (value == null) {
			return undefined;
		}
		const ix = value.findIndex((v, i, a) => predicate(v, BigInt(i), a));
		return ix < 0 ? undefined : BigInt(ix);
	},
	typeIndexFinder,
);

export const funcLastIndex = new Constant(
	(value: Value[], predicate: (v: Value, i: bigint, a: Value[]) => boolean) => {
		if (value == null) {
			return undefined;
		}
		for (let i = value.length - 1; i >= 0; i--) {
			if (predicate(value[i], BigInt(i), value)) {
				return BigInt(i);
			}
		}
		return undefined;
	},
	typeIndexFinder,
);

export const funcEvery = new Constant(
	(value: Value[], predicate: (v: Value, i: bigint, a: Value[]) => boolean) =>
		value?.every((v, i, a) => predicate(v, BigInt(i), a)) ?? false,
	typeConditionSet,
);

export const funcAny = new Constant(
	(value: Value[], predicate: (v: Value, i: bigint, a: Value[]) => boolean) =>
		value?.some((v, i, a) => predicate(v, BigInt(i), a)) ?? false,
	typeConditionSet,
);

export const funcFlatten = new Constant(
	(values: Value[], depth?: bigint) =>
		values ? (values as [])?.flat(Number(depth ?? 1)) as Value : undefined,
	Type.functionType([[Type.Array, [Type.Array, Type.OptionalInteger]]]),
);

export const funcReverse = new Constant(
	(value: Value[]) =>
		value ? [...value].reverse() : undefined,
	Type.functionType([[Type.Array, [Type.Array]]]),
);

export const funcDerive = new Constant(
	(value: Value[], transform: (v: Value, i: bigint, a: Value[]) => Value) =>
		value?.map((v, i, a) => transform(v, BigInt(i), a)),
	Type.functionType([[Type.Array, [
		Type.Array,
		Type.functionType([[Type.Any, [Type.Any, Type.Integer, Type.Array]]]),
	]]]),
);

export const funcFilter = new Constant(
	(value: Value[], predicate: (v: Value, i: bigint, a: Value[]) => boolean) =>
		value?.filter((v, i, a) => predicate(v, BigInt(i), a)),
	Type.functionType([[Type.Array, [Type.Array, typePredicate]]]),
);

export const funcReduce = new Constant(
	(value: Value[], reducer: (acc: Value, v: Value, i: bigint, arr: Value[]) => Value, initial?: Value) =>
		initial != null
			? value?.reduce((p, v, i, a) => reducer(p, v, BigInt(i), a), initial)
			: value?.reduce((p, v, i, a) => reducer(p, v, BigInt(i), a)),
	Type.functionType([[Type.Any, [
		Type.Array,
		Type.functionType([[Type.Any, [Type.Any, Type.Any, Type.Integer, Type.Array]]]),
		Type.Any,
	]]]),
);

export const funcCompose = new Constant(
	(value: string[], callback: (acc: { [ key: string ]: Value }, v: string, i: bigint, arr: string[]) => Value) => {
		if (value == null) {
			return undefined;
		}
		let obj = Object.create(null) as Record<string, Value>;
		for (let i = 0; i < value.length; ++i) {
			const key =  value[i];
			const item = callback(obj, key, BigInt(i), value);
			obj = Object.assign(Object.create(null) as Record<string, Value>, obj, { [key]: item });
		}
		return obj;
	},
	Type.functionType([[Type.Object, [
		Type.arrayType(Type.String),
		Type.functionType([[Type.Any, [Type.Object, Type.String, Type.Integer, Type.Array]]]),
	]]]),
);

const funcJoin = new Constant(
	(...values: (Value[] | Value[][])[]) =>
		values.flat(),
	Type.functionType([[Type.Array, [Type.arrayType(Type.Array)], { variadic: true }]]),
);

export const funcRange = new Constant(
	(value1: bigint, value2: bigint) => {
		const [min, max] = value1 < value2 ? [value1, value2] : [value2, value1];
		return [...Array(Number(max - min) + 1).keys()].map((i) => BigInt(i) + min);
	},
	Type.functionType([[Type.arrayType(Type.Integer), [Type.Integer, Type.Integer]]]),
);

const funcUnique = new Constant(
	(value: Value[]) => {
		const result: Value[] = [];
		value?.forEach((i) => {
			if (result.every((v) => !equals(v, i))) {
				result.push(i);
			}
		});
		return result;
	},
	Type.functionType([[Type.Array, [Type.Array]]]),
);

const funcIntersection = new Constant(
	(value1: Value[], value2: Value[]) =>
		value1?.filter((i) => value2?.some((v) => equals(v, i))) ?? [],
	typeArrayOperator,
);

const funcDifference = new Constant(
	(value1: Value[], value2: Value[]) =>
		[...value1?.filter((i) => value2?.every((v) => !equals(v, i))) ?? [], ...value2?.filter((i) => value1?.every((v) => !equals(v, i))) ?? []],
	typeArrayOperator,
);

export const globArray = Object.assign(Object.create(null), {
	Join: funcJoin,
	Range: funcRange,
	Unique: funcUnique,
	Intersection: funcIntersection,
	Difference: funcDifference,
});
