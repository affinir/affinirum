import { Constant } from "../Constant.js";
import { Type } from "../Type.js";
import { isWhiteSpaceSymbol } from "./String.js";

export type BufferFormatting = "hex" | "base64";
export const EmptyBuffer = new ArrayBuffer(0);

const codeZero = "0".charCodeAt(0), codeNine = "9".charCodeAt(0);
const codeUpperA = "A".charCodeAt(0), codeUpperF = "F".charCodeAt(0);
const coderLowerA = "a".charCodeAt(0), codeLowerF = "f".charCodeAt(0);
const codeComment = "/".charCodeAt(0), codeNewLine = "\n".charCodeAt(0);

export const parseBoundedInteger = (input: string, base: 10 | 16, min: number, max: number): number => {
	if (input.length === 0) {
		throw new Error(`Invalid IP component: ${input}`);
	}
	let value = 0;
	for (let i = 0; i < input.length; i++) {
		const code = input.charCodeAt(i);
		let digit: number;
		if (code >= codeZero && code <= codeNine) {
			digit = code - codeZero;
		}
		else if (base === 16 && code >= codeUpperA && code <= codeUpperF) {
			digit = code - codeUpperA + 10;
		}
		else if (base === 16 && code >= coderLowerA && code <= codeLowerF) {
			digit = code - coderLowerA + 10;
		}
		else {
			throw new Error(`Invalid character: ${input.charAt(i)}`);
		}
		value = value * base + digit;
	}
	if (value < min || value > max) {
		throw new Error(`Invalid integer: ${value}`);
	}
	return value;
}

export const equalsBuffers = (value1: ArrayBuffer, value2: ArrayBuffer) => {
	if (value1.byteLength !== value2.byteLength) {
		return false;
	}
	const dv1 = new DataView(value1);
	const dv2 = new DataView(value2);
	const length = dv1.byteLength;
	const fastSearchLength = length - 3;
	for (let i = 0; i < length;) {
		if (i < fastSearchLength) {
			if (dv1.getUint32(i) !== dv2.getUint32(i)) {
				return false;
			}
			i += 4;
		}
		else {
			if (dv1.getUint8(i) !== dv2.getUint8(i)) {
				return false;
			}
			++i;
		}
	}
	return true;
};

export const containsBuffer = (value: ArrayBuffer, search: ArrayBuffer, startPos?: number) => {
	if (value.byteLength < search.byteLength) {
		return false;
	}
	if (search.byteLength === 0) {
		return true;
	}
	const pos = startPos == null ? 0 : startPos < 0 ? value.byteLength + startPos : startPos;
	if (pos < 0 || pos > value.byteLength - search.byteLength) {
		return false;
	}
	const dvv = new DataView(value);
	const dvs = new DataView(search);
	const searchLength = value.byteLength - search.byteLength;
	const fastSearchLength = search.byteLength - search.byteLength % 4;
	for (let i = pos; i <= searchLength; ++i) {
		let matched = true;
		let ii = 0;
		for (; ii < fastSearchLength; ii += 4) {
			if (dvv.getUint32(i + ii) !== dvs.getUint32(ii)) {
				matched = false;
				break;
			}
		}
		for (; matched && ii < search.byteLength; ++ii) {
			if (dvv.getUint8(i + ii) !== dvs.getUint8(ii)) {
				matched = false;
				break;
			}
		}
		if (matched) {
			return true;
		}
	}
	return false;
};

export const concatBuffers = (value1: ArrayBuffer, value2: ArrayBuffer) => {
	const bytes = new Uint8Array(value1.byteLength + value2.byteLength);
	bytes.set(new Uint8Array(value1), 0);
	bytes.set(new Uint8Array(value2), value1.byteLength);
	return bytes.buffer;
};

export const formatBuffer = (value: ArrayBuffer, formatting: BufferFormatting = "hex") => {
	if (formatting === "base64") {
		let binary = "";
		const bytes = new Uint8Array(value);
		const chunkSize = 0x4000;
		for (let i = 0; i < bytes.length; i += chunkSize) {
			const chunk = bytes.subarray(i, i + chunkSize);
			binary += String.fromCharCode(...chunk);
		}
		return btoa(binary);
	}
	else if (formatting === "hex") {
		const bytes = new Uint8Array(value);
		let str = "";
		for (let i = 0; i < bytes.byteLength; ++i) {
			str += bytes[i].toString(16).padStart(2, "0");
		}
		return str;
	}
	throw new Error(`${formatting} formatting not supported`);
};

export const parseBuffer = (value?: string) => {
	if (value == null) {
		return undefined;
	}
	const bytes = new Uint8Array(Math.ceil(value.length / 2));
	for (let i = 0, c = 0; c < value.length; ++i) {
		bytes[i] = parseBoundedInteger(value.slice(c, c += 2), 16, 0, 0xff);
	}
	return bytes.buffer;
};

export const formatLiteralBuffer = (value: ArrayBuffer) => `\`${formatBuffer(value)}\``;

export const parseLiteralBuffer = (value: string, offset = 0) => {
	const q = value.charCodeAt(offset);
	for (let i = offset + 1, bytes: number[] = [], digits = [0, 0], ix = 0; i < value.length; ++i) {
		const code = value.charCodeAt(i);
		if (code === q) {
			if (ix === 1) {
				bytes.push(digits[0]);
			}
			return [new Uint8Array(bytes).buffer, i + 1] as const;
		}
		if (code >= codeZero && code <= codeNine) {
			digits[ix++] = code - codeZero;
		}
		else if (code >= codeUpperA && code <= codeUpperF) {
			digits[ix++] = code - codeUpperA + 10;
		}
		else if (code >= coderLowerA && code <= codeLowerF) {
			digits[ix++] = code - coderLowerA + 10;
		}
		else if (code === codeComment) {
			if (i === value.indexOf("///", i)) {
				i = value.indexOf("///", i + 3);
				if (i < 0) {
					throw new Error("missing closing comment mark");
				}
				i += 2;
			}
			else if (i === value.indexOf("//", i)) {
				let c = value.charCodeAt(i += 2);
				while (c !== codeNewLine && c !== q && !Number.isNaN(c)) {
					c = value.charCodeAt(++i);
				}
				--i;
			}
			else {
				throw new Error("unexpected symbol '/'");
			}
		}
		else if (!isWhiteSpaceSymbol(value.charAt(i))) {
			throw new Error(`unexpected symbol '${value.charAt(i)}'`);
		}
		if (ix > 1) {
			bytes.push(digits[0] << 4 | digits[1]);
			ix = 0;
		}
	}
	throw new Error(`missing closing buffer quotation mark ${String.fromCharCode(q)}`);
};

export const funcByteAt = new Constant(
	(value: ArrayBuffer, pos: bigint) => {
		if (value == null) {
			throw new Error("unable to call a method on null value")
		}
		const p = pos < 0 ? value.byteLength + Number(pos) : Number(pos);
		return p >= 0 && p < value.byteLength ? value.slice(p, p + 1) : undefined;
	},
	Type.functionType([[Type.OptionalBuffer, [Type.Buffer, Type.Integer]]]),
);

const funcRandomBuffer = new Constant(
	(value: bigint) =>
		value == null || value <= 0n ? new Uint8Array(0).buffer : crypto.getRandomValues(new Uint8Array(Number(value))).buffer,
	Type.functionType([[Type.Buffer, [Type.Integer]]], { volatile: true }),
);

const funcParseBuffer = new Constant(
	(value: string | undefined) =>
		parseBuffer(value),
	Type.functionType([[Type.OptionalBuffer, [Type.OptionalString]]]),
);

export const globBuffer = Object.assign(Object.create(null), {
	Random: funcRandomBuffer,
	Parse: funcParseBuffer,
});
