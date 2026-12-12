// JSON Canonicalization Scheme, RFC 8785.
// Object members are sorted by their UTF-16 code units, numbers use the
// ECMAScript number form, strings use the JSON.stringify escaping and
// members whose value is undefined are dropped.

export function canonicalize(value: unknown): string {
  const out = serialize(value);
  if (out === undefined) throw new Error("JCS: top-level value cannot be undefined");
  return out;
}

function serialize(value: unknown): string | undefined {
  if (value === null) return "null";

  switch (typeof value) {
    case "boolean":
      return value ? "true" : "false";
    case "number":
      if (!Number.isFinite(value)) throw new Error("JCS: numbers must be finite");
      // ECMAScript Number.prototype.toString is the RFC 8785 number form; -0 becomes 0.
      return JSON.stringify(value);
    case "string":
      return JSON.stringify(value);
    case "undefined":
    case "function":
    case "symbol":
      return undefined;
    case "bigint":
      throw new Error("JCS: bigint is not a JSON value");
  }

  if (Array.isArray(value)) {
    const items = value.map((item) => serialize(item) ?? "null");
    return `[${items.join(",")}]`;
  }

  const record = value as Record<string, unknown>;
  if (typeof (record as { toJSON?: unknown }).toJSON === "function") {
    return serialize((record as { toJSON: () => unknown }).toJSON());
  }

  const members: string[] = [];
  for (const key of Object.keys(record).sort()) {
    const member = serialize(record[key]);
    if (member !== undefined) members.push(`${JSON.stringify(key)}:${member}`);
  }
  return `{${members.join(",")}}`;
}
