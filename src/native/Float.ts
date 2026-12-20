import { Constant } from "../Constant.js";
import { Type } from "../Type.js";

export type FloatEncoding = "f32" | "f32le" | "f64" | "f64le";

export const encodeFloat = (value: number, encoding: FloatEncoding = "f64") => {
	let bits = "";
	for (let i = 0; i < encoding.length; ++i) {
		const c = encoding[i];
		if (c >= "0" && c <= "9") {
			bits += c;
		}
	}
	const dv = new DataView(new Uint8Array(Number.parseInt(bits) / 8).buffer);
	switch (encoding) {
		case "f32": dv.setFloat32(0, value); break;
		case "f32le": dv.setFloat32(0, value, true); break;
		case "f64": dv.setFloat64(0, value); break;
		case "f64le": dv.setFloat64(0, value, true); break;
		default: throw new Error(`${encoding} encoding not supported`);
	}
	return dv.buffer;
};

const decodeFloat = (value?: ArrayBuffer, encoding: FloatEncoding = "f64", byteOffset?: number) => {
	if (value == null) {
		return undefined;
	}
	const offset = byteOffset ?? 0;
	if (offset < 0) {
		return undefined;
	}
	const dv = new DataView(value);
	switch (encoding) {
		case "f32": return value.byteLength < offset + 4
			? undefined
			: dv.getFloat32(offset);
		case "f32le": return value.byteLength < offset + 4
			? undefined
			: dv.getFloat32(offset, true);
		case "f64": return value.byteLength < offset + 8
			? undefined
			: dv.getFloat64(offset);
		case "f64le": return value.byteLength < offset + 8
			? undefined
			: dv.getFloat64(offset, true);
		default: throw new Error(`${encoding} encoding not supported`);
	}
};

export const formatFloat = (value: number, formatting?: string) => {
	if (formatting) {
		const nformat = JSON.parse(`{${formatting}}`);
		if (typeof nformat === "object") {
			return new Intl.NumberFormat(undefined, {
				minimumIntegerDigits: nformat?.min_integer_digits,
				minimumFractionDigits: nformat?.min_fraction_digits,
				maximumFractionDigits: nformat?.max_fraction_digits,
				minimumSignificantDigits: nformat?.min_significant_digits,
				maximumSignificantDigits: nformat?.max_significant_digits,
				notation: nformat?.notation,
			}).format(value);
		}
	}
	return Number.isInteger(value)
		? `${value.toString()}.0`
		: value.toString();
};

export const formatLiteralFloat = (value: number) => {
	const str = value.toString();
	return Number.isInteger(value) && !str.includes("e")
		? `${str}.0`
		: str;
};

const typeAggregator = Type.functionType([[Type.Float, [Type.arrayType(Type.Number)], { variadic: true }]]);
const typeTransform = Type.functionType([[Type.Float, [Type.Number]]]);

const funcSum = new Constant(
	(...values: (number | bigint)[]) =>
		values.reduce((acc: number, val) => acc + Number(val), 0),
	typeAggregator,
);

const funcMin = new Constant(
	(...values: (number | bigint)[]) => {
		if (values.length === 0) {
			throw new Error("function requires at least one argument");
		}
		return Math.min(Number.POSITIVE_INFINITY, ...values.map((i) => Number(i)));
	},
	typeAggregator,
);

const funcMax = new Constant(
	(...values: (number | bigint)[]) => {
		if (values.length === 0) {
			throw new Error("function requires at least one argument");
		}
		return Math.max(Number.NEGATIVE_INFINITY, ...values.map((i) => Number(i)));
	},
	typeAggregator,
);

const funcExponent = new Constant(
	(value: number | bigint) =>
		Math.exp(Number(value)),
	typeTransform,
);

const funcLogarithm = new Constant(
	(value: number | bigint) =>
		Math.log(Number(value)),
	typeTransform,
);

const funcAbs = new Constant(
	(value: number | bigint) =>
		Math.abs(Number(value)),
	typeTransform,
);

const funcCeil = new Constant(
	(value: number | bigint) =>
		Math.ceil(Number(value)),
	typeTransform,
);

const funcFloor = new Constant(
	(value: number | bigint) =>
		Math.floor(Number(value)),
	typeTransform,
);

const funcRound = new Constant(
	(value: number | bigint) =>
		Math.round(Number(value)),
	typeTransform,
);

const funcTruncate = new Constant(
	(value: number | bigint) =>
		Math.trunc(Number(value)),
	typeTransform,
);

const funcRandomFloat = new Constant(
	(value: number | bigint) =>
		value == null ? undefined : Math.random() * Number(value),
	Type.functionType([[Type.Float, [Type.Number]]], { volatile: true }),
);

const funcDecodeFloat = new Constant(
	(value: ArrayBuffer | undefined, encoding?: FloatEncoding, byteOffset?: bigint) =>
		decodeFloat(value, encoding ?? "f64", byteOffset == null ? undefined : Number(byteOffset)),
	Type.functionType([[Type.OptionalFloat, [Type.OptionalBuffer, Type.OptionalString, Type.OptionalInteger]]]),
);

const funcParseFloat = new Constant(
	(value: string | undefined) =>
		value ? Number.parseFloat(value) : undefined,
	Type.functionType([[Type.OptionalFloat, [Type.OptionalString]]]),
);

export const funcFloat = new Constant(
	(value: boolean | Date | bigint) =>
		Number(value),
	Type.functionType([
		[Type.Float, [Type.Boolean]],
		[Type.Float, [Type.Timestamp]],
		[Type.Float, [Type.Integer]],
	]),
);

export const globFloat = Object.assign(Object.create(null), {
	NAN: new Constant(Number.NaN),
	PositiveInfinity: new Constant(Number.POSITIVE_INFINITY),
	NegativeInfinity: new Constant(Number.NEGATIVE_INFINITY),
	Epsilon: new Constant(Number.EPSILON),
	Sum: funcSum,
	Min: funcMin,
	Max: funcMax,
	Exponent: funcExponent,
	Logarithm: funcLogarithm,
	Abs: funcAbs,
	Ceil: funcCeil,
	Floor: funcFloor,
	Round: funcRound,
	Truncate: funcTruncate,
	Random: funcRandomFloat,
	Decode: funcDecodeFloat,
	Parse: funcParseFloat,
});
