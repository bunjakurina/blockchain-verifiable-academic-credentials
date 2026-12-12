/**
 * JSON Canonicalization Scheme (RFC 8785).
 * No whitespace; object members sorted by the UTF-16 code units of their names; numbers in
 * ECMAScript's shortest round-trip form; strings escaped as JSON.stringify does. The same
 * object therefore always produces the same bytes, and so the same hash.
 */
export function canonicalize(value: unknown): string {
  switch (typeof value) {
    case "string":
    case "boolean":
      return JSON.stringify(value);
    case "number":
      if (!Number.isFinite(value)) throw new TypeError("JCS: numrat e pafundëm ose NaN nuk lejohen");
      return JSON.stringify(value);
    case "object": {
      if (value === null) return "null";
      if (Array.isArray(value)) return "[" + value.map((v) => canonicalize(v ?? null)).join(",") + "]";
      const obj = value as Record<string, unknown>;
      const keys = Object.keys(obj)
        .filter((k) => obj[k] !== undefined)
        .sort();
      return "{" + keys.map((k) => JSON.stringify(k) + ":" + canonicalize(obj[k])).join(",") + "}";
    }
    default:
      throw new TypeError(`JCS: lloj vlere i pambështetur (${typeof value})`);
  }
}
