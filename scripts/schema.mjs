// A small JSON Schema checker with no dependencies. It supports the keywords index.schema.json uses: type,
// const, enum, required, properties, additionalProperties, items, minItems, maxItems, uniqueItems, minLength,
// maxLength, minimum, maximum, pattern and local $ref. It returns a list of plain sentences (empty when valid).

export function validate(schema, value, root = schema, at = "") {
  const errors = [];
  const here = at || "the index";
  const fail = (msg) => errors.push(`${here}: ${msg}`);
  if (schema.$ref) {
    const target = schema.$ref.replace(/^#\//, "").split("/").reduce((s, k) => s?.[k], root);
    if (!target) return [`${here}: the schema refers to ${schema.$ref}, which does not exist`];
    return validate(target, value, root, at);
  }
  const kind = Array.isArray(value) ? "array" : value === null ? "null" : Number.isInteger(value) ? "integer" : typeof value;
  if (schema.type) {
    const ok = schema.type === kind || (schema.type === "number" && kind === "integer");
    if (!ok) return [`${here}: should be ${schema.type}, not ${kind}`];
  }
  if ("const" in schema && value !== schema.const) fail(`should be ${JSON.stringify(schema.const)}`);
  if (schema.enum && !schema.enum.includes(value)) fail(`should be one of ${schema.enum.join(", ")}`);
  if (typeof value === "string") {
    if (schema.minLength !== undefined && value.length < schema.minLength) fail(`is too short`);
    if (schema.maxLength !== undefined && value.length > schema.maxLength) fail(`is longer than ${schema.maxLength} characters`);
    if (schema.pattern && !new RegExp(schema.pattern).test(value)) fail(`${JSON.stringify(value)} is not in the form the schema asks for`);
  }
  if (typeof value === "number") {
    if (schema.minimum !== undefined && value < schema.minimum) fail(`is less than ${schema.minimum}`);
    if (schema.maximum !== undefined && value > schema.maximum) fail(`is more than ${schema.maximum}`);
  }
  if (Array.isArray(value)) {
    if (schema.minItems !== undefined && value.length < schema.minItems) fail(`has fewer than ${schema.minItems} items`);
    if (schema.maxItems !== undefined && value.length > schema.maxItems) fail(`has more than ${schema.maxItems} items`);
    if (schema.uniqueItems && new Set(value.map((v) => JSON.stringify(v))).size !== value.length) fail(`repeats an item`);
    if (schema.items) value.forEach((v, i) => errors.push(...validate(schema.items, v, root, `${at}[${i}]`)));
  }
  if (kind === "object") {
    for (const k of schema.required ?? []) if (!(k in value)) fail(`is missing "${k}"`);
    const props = schema.properties ?? {};
    for (const [k, v] of Object.entries(value)) {
      if (props[k]) errors.push(...validate(props[k], v, root, at ? `${at}.${k}` : k));
      else if (schema.additionalProperties === false) fail(`has "${k}", which the schema does not know`);
    }
  }
  return errors;
}
