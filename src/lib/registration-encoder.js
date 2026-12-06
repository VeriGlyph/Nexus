// CIP-88 registration encoding for Nexus (version 1 registrations).
//
// Every field is encoded as the type its CDDL gives it: byte string, text
// string or unsigned integer. Nothing is decided by what a value looks like,
// so a ticker such as "BEEF" or a numeric string stays text, and a policy id,
// key or signature always becomes bytes.
//
// Field types come from github.com/cardano-foundation/CIPs:
//   CIP-0088/README.md, "Registration Metadata Format", "Registration Payload
//     Object" and "Registration Witness Array"
//   CIP-0088/CIPs/common/CIP88_Master_v2.cddl (token-scope, validation-details,
//     scope-details, v1_witness)
//   CIP-0088/CIPs/common/token-project-details_v1.cddl and the CIP-25 / CIP-68
//     extensions (cip25-details, cip68-details)
//   CIP-0088/CIPs/0026, 0027 and 0086 (extension README and CDDL each)
//   CIP-0068/README.md, "Labels": asset names carry a four-byte label prefix,
//     which is part of the asset name bytes and is passed through untouched.

/* global BigInt */
import { Encoder } from "cbor-x";
import { byteLength, splitText } from "./text-chunks.js";

// Metadata text and byte strings are at most 64 bytes.
export const MAX_CHUNK = 64;

// Plain CBOR maps (no tag 259) and plain byte strings (no tag 64).
const encoder = new Encoder({ useTag259ForMaps: false, tagUint8Array: false });

const HEX = /^([0-9a-fA-F]{2})*$/;

export function hexToBytes(hex, path) {
  if (typeof hex !== "string" || !HEX.test(hex)) {
    throw new Error(
      `${path}: expected a hex string with an even number of digits`
    );
  }
  const bytes = new Uint8Array(hex.length / 2);
  for (let i = 0; i < bytes.length; i++) {
    bytes[i] = parseInt(hex.substr(i * 2, 2), 16);
  }
  return bytes;
}

export function bytesToHex(bytes) {
  let out = "";
  for (let i = 0; i < bytes.length; i++) {
    out += (bytes[i] < 16 ? "0" : "") + bytes[i].toString(16);
  }
  return out;
}

// Errors name the field the way the form labels it. `detail` keeps the path
// into the data for anyone debugging.
export class EncodingError extends Error {
  constructor(path, problem) {
    super(`${fieldLabel(path)} ${problem}`);
    this.name = "EncodingError";
    this.path = path;
    this.detail = path;
  }
}

const LABELS = [
  [/^payload\.1\[1\]/, "Policy ID"],
  [/^payload\.1/, "Policy script"],
  [/^payload\.2/, "Supported feature set"],
  [/^payload\.3/, "Validation method"],
  [/^payload\.4/, "Nonce"],
  [/^payload\.5/, "Data Oracle URI"],
  [/^payload\.6\.(25|68)\.0/, "Details version"],
  [/^payload\.6\.(25|68)\.1\.0/, "Collection Name"],
  [/^payload\.6\.(25|68)\.1\.1/, "Collection Description"],
  [/^payload\.6\.(25|68)\.1\.2/, "Project Profile Image"],
  [/^payload\.6\.(25|68)\.1\.3/, "Project Banner Image"],
  [/^payload\.6\.(25|68)\.1\.4/, "NSFW flag"],
  [/^payload\.6\.(25|68)\.1\.5/, "Project Social Media"],
  [/^payload\.6\.(25|68)\.1\.6/, "Artist Name"],
  [/^payload\.6\.26\.1\[\d+\]\.0\[0\]/, "Token Policy ID"],
  [/^payload\.6\.26\.1\[\d+\]\.0/, "Asset ID"],
  [/^payload\.6\.26\.1\[\d+\]\.1/, "Asset Display Name"],
  [/^payload\.6\.26\.1\[\d+\]\.2/, "Token Description"],
  [/^payload\.6\.26\.1\[\d+\]\.3/, "Asset Ticker"],
  [/^payload\.6\.26\.1\[\d+\]\.4/, "Token Decimal Places"],
  [/^payload\.6\.26\.1\[\d+\]\.5/, "Token Website URL"],
  [/^payload\.6\.26\.1\[\d+\]\.6/, "Token Image"],
  [/^payload\.6\.26\.1\[\d+\]\.7\[0\]/, "Beacon Token Policy ID"],
  [/^payload\.6\.26\.1\[\d+\]\.7/, "Beacon Token Asset ID"],
  [/^payload\.6\.26/, "Fungible token data"],
  [/^payload\.6\.27\.1\.1/, "Royalty Rate"],
  [/^payload\.6\.27\.1\.2/, "Royalty Address"],
  [/^payload\.6\.27/, "Token royalty details"],
  [/^payload\.6\.86\.1\.1/, "Main Address"],
  [/^payload\.6\.86\.1\.2/, "Update Address"],
  [/^payload\.6\.86/, "Update oracle details"],
  [/^witnesses\[\d+\]\[0\]/, "Signing public key"],
  [/^witnesses\[\d+\]\[1\]/, "Signature"],
  [/^witnesses/, "Signature"],
];

export function fieldLabel(path) {
  const hit = LABELS.find(([re]) => re.test(path));
  return hit ? hit[1] : path;
}

const fail = (path, problem) => {
  throw new EncodingError(path, problem);
};

// Field types. Each takes (value, path) and returns a CBOR-ready value.

const UINT64_MAX = 2n ** 64n - 1n;

// Unsigned integers: numbers, bigints or digit strings (a number input in a
// form hands over a string). Values from 2^32 up are written as 8-byte
// integers; cbor-x would otherwise write them as floats.
export function uint(value, path) {
  let n;
  if (typeof value === "bigint") {
    n = value;
  } else if (typeof value === "number" && Number.isSafeInteger(value)) {
    n = BigInt(value);
  } else if (typeof value === "string" && /^[0-9]+$/.test(value)) {
    n = BigInt(value);
  } else {
    fail(path, "must be a whole number, zero or more");
  }
  if (n < 0n || n > UINT64_MAX) {
    fail(path, "must be a whole number between 0 and 18446744073709551615");
  }
  return n < 2n ** 32n ? Number(n) : n;
}

export function text(value, path) {
  if (typeof value !== "string") {
    fail(path, "must be text");
  }
  if (byteLength(value) > MAX_CHUNK) {
    fail(path, `is longer than ${MAX_CHUNK} bytes`);
  }
  return value;
}

// A decimal number carried as text (CIP-27 rate: "0.05"). Metadata has no
// floats.
export function decimalText(value, path) {
  if (typeof value === "number" && Number.isFinite(value)) {
    value = String(value);
  }
  return text(value, path);
}

export function bytes(min, max) {
  return (value, path) => {
    if (typeof value !== "string" || !HEX.test(value)) {
      fail(path, "must be hex with an even number of digits");
    }
    const out = hexToBytes(value, path);
    if (out.length < min || out.length > max) {
      fail(
        path,
        min === max
          ? `must be ${min} bytes long, not ${out.length}`
          : `must be ${min} to ${max} bytes long, not ${out.length}`
      );
    }
    return out;
  };
}

export function list(item) {
  return (value, path) => {
    if (!Array.isArray(value)) {
      fail(path, "must be a list");
    }
    return value.map((v, i) => item(v, `${path}[${i}]`));
  };
}

export function tuple(...items) {
  return (value, path) => {
    if (!Array.isArray(value) || value.length !== items.length) {
      fail(path, `must be a list of ${items.length} items`);
    }
    return items.map((item, i) => item(value[i], `${path}[${i}]`));
  };
}

// An optional field that the form leaves as an empty string (or an empty list
// for a list field) when cleared is not written.
export function optional(type) {
  return (value, path) =>
    value === "" || (Array.isArray(value) && value.length === 0)
      ? undefined
      : type(value, path);
}

// Text that is meant to be concatenated (URI parts, addresses). Parts over 64
// bytes are split, which does not change the concatenated value. A single
// string is accepted and split.
export function chunkedText(value, path) {
  const parts = Array.isArray(value) ? value : [value];
  const out = [];
  parts.forEach((part, i) => {
    if (typeof part !== "string") {
      fail(`${path}[${i}]`, "must be text");
    }
    out.push(...splitText(part, MAX_CHUNK));
  });
  return out;
}

// Hex that is meant to be concatenated (the native script CBOR). Parts over 64
// bytes are split; a single string is accepted and split.
export function chunkedBytes(value, path) {
  const parts = Array.isArray(value) ? value : [value];
  const out = [];
  parts.forEach((part, i) => {
    if (typeof part !== "string" || !HEX.test(part)) {
      fail(`${path}[${i}]`, "must be hex with an even number of digits");
    }
    const b = hexToBytes(part, `${path}[${i}]`);
    for (let at = 0; at < Math.max(b.length, 1); at += MAX_CHUNK) {
      out.push(b.slice(at, at + MAX_CHUNK));
    }
  });
  return out;
}

const isAbsent = (v) => v === null || v === undefined || Number.isNaN(v);

// A map with integer keys, written in ascending key order. Entries whose value
// is null, undefined or NaN (an emptied number field) are left out, except for
// the keys in `required`, which are refused when absent. Keys not in `fields`
// fall back to `encodeLoose`.
export function map(fields, required = []) {
  return (value, path) => {
    if (value === null || typeof value !== "object" || Array.isArray(value)) {
      fail(path, "must be an object");
    }
    const given = Object.entries(value).map(([k, v]) => [parseInt(k, 10), v]);
    for (const key of required) {
      const hit = given.find(([k]) => k === key);
      if (!hit || isAbsent(hit[1])) {
        fail(`${path}.${key}`, "is required");
      }
    }
    const out = new Map();
    given
      .filter(([, v]) => !isAbsent(v))
      .sort((a, b) => a[0] - b[0])
      .forEach(([key, v]) => {
        if (!Number.isInteger(key)) {
          fail(path, "has a key that is not a number");
        }
        const type = fields[key];
        const encoded = type
          ? type(v, `${path}.${key}`)
          : encodeLoose(v, `${path}.${key}`);
        if (encoded !== undefined) {
          out.set(key, encoded);
        }
      });
    return out;
  };
}

// Fields no table entry covers: strings stay text, numbers stay numbers,
// objects become integer-keyed maps. Never bytes.
export function encodeLoose(value, path) {
  if (Array.isArray(value)) {
    return value.map((v, i) => encodeLoose(v, `${path}[${i}]`));
  }
  if (value !== null && typeof value === "object") {
    return map({})(value, path);
  }
  if (typeof value === "string") {
    return text(value, path);
  }
  if (Number.isInteger(value) && value < 0) {
    fail(path, "must not be a negative number");
  }
  return value;
}

// Field tables.

const policyId = bytes(28, 28);
const assetName = bytes(0, 32);
const tokenAsset = tuple(policyId, assetName);
// URI parts: split when over 64 bytes, as concatenation is unchanged.
const uriArray = (v, p) => list(text)(chunkedText(v, p), p);

// CIP-0088 README "1. Scope" and CIP88_Master_v2.cddl token-scope:
// [0, policy_id(28), [+ bytes(1..64)]]
const scope = tuple(uint, policyId, chunkedBytes);

// The project image and banner (CIP-25 and CIP-68 keys 2 and 3). The form
// stores one plain string and Nexus has always written it as text; the CDDL
// asks for a URI array ([scheme, ...path parts]). This is the one place to
// change if Nexus moves to the array: replace the body with `uriArray`.
const projectUri = optional((v, p) =>
  typeof v === "string" ? text(v, p) : uriArray(v, p)
);

// token-project-details_v1.cddl, used for both CIP-25 and CIP-68. Optional
// text a user has cleared (an empty string) is not written.
const projectDetails = map({
  0: text,
  1: optional(list(text)),
  2: projectUri,
  3: projectUri,
  4: uint,
  5: list(tuple(text, uriArray)),
  6: optional(text),
});

// CIP26_v1.cddl fungible-details. The beacon token is at key 7, as the CDDL
// and field table say.
const fungibleToken = map(
  {
    0: tokenAsset,
    1: text,
    2: list(text),
    3: optional(text),
    4: uint,
    5: optional(uriArray),
    6: optional(uriArray),
    7: tokenAsset,
  },
  [0, 1, 2]
);

// A beacon token whose fields were all left blank is not written.
const fungibleDetails = (value, path) => {
  const beacon = value && value[7];
  if (Array.isArray(beacon) && beacon.every((v) => v === "" || v == null)) {
    value = { ...value };
    delete value[7];
  }
  return fungibleToken(value, path);
};

const cipDetails = map({
  25: map({ 0: uint, 1: projectDetails }),
  68: map({ 0: uint, 1: projectDetails }),
  26: map({ 0: uint, 1: list(fungibleDetails) }),
  // Keys 1 (rate) and 2 (address) follow the CIP-27 CDDL and the CIP-88 main
  // example. The rate is text.
  27: map({ 0: uint, 1: map({ 1: decimalText, 2: chunkedText }) }),
  // The CIP-86 extension specifies address bytes at keys 1 and 2 of the
  // details. Nexus nests them one level down ({0: 1, 1: {1: ..., 2: ...}}),
  // because the form is bound to key 1, and writes bech32 text in chunks. Both
  // are kept as registered on chain.
  86: map({ 0: uint, 1: map({ 1: chunkedText, 2: chunkedText }) }),
});

// CIP88_Master_v2.cddl scope-details. The oracle URI is written as one text
// string, as Nexus always has; the CDDL asks for a URI array.
const payload = map(
  {
    1: scope,
    2: list(uint),
    3: tuple(uint),
    4: uint,
    5: optional(text),
    6: cipDetails,
  },
  [1, 2, 3, 4]
);

// v1_witness: [vkey(32), signature(64)]
const witness = tuple(bytes(32, 32), bytes(64, 64));

export function encodePayload(data) {
  return payload(data, "payload");
}

export function encodeWitnesses(witnesses) {
  return list(witness)(witnesses, "witnesses");
}

export function cborHex(value) {
  return bytesToHex(encoder.encode(value));
}

// Hex of the CBOR payload map: the bytes a v1 registration is signed over.
export function encodePayloadHex(data) {
  return cborHex(encodePayload(data));
}

// Hex of the metadata value stored under label 867:
// {0: 1, 1: payload, 2: [witnesses]}
export function encodeRegistrationHex(data, witnesses) {
  const envelope = new Map();
  envelope.set(0, 1);
  envelope.set(1, encodePayload(data));
  envelope.set(2, encodeWitnesses(witnesses));
  return cborHex(envelope);
}

// The same registration around payload bytes that are already encoded (and
// possibly signed), so the payload is written exactly as given.
export function encodeRegistrationFromPayloadHex(payloadHex, witnesses) {
  // a3: map of 3; 00 01: version 1; 01 <payload>; 02 <witnesses>
  return `a3000101${payloadHex}02${cborHex(encodeWitnesses(witnesses))}`;
}
