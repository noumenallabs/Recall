// Item format, not an exam simulator. Historic Roman-numeral/pick-a-pair strings
// keep their single-choice meaning. Never infer a selection mode from option text.
export const ITEM_FORMAT_VERSION = 1;
const formatFields = ["formatVersion", "selectionKind", "answerIndices"];

/**
 * Decode author-side answer metadata. Do not send this object into a pre-answer
 * learner payload. A versioned key must be in strictly increasing option order
 * so swapping key order does not create a new version with the same meaning.
 * @param {unknown} input
 * @returns {{selectionKind: 'single'|'multiple', answerIndices:number[], fields: {answerIndex:number}|{formatVersion:1,selectionKind:'single'|'multiple',answerIndices:number[]}}|null}
 */
export function authoredAnswer(input) {
  if (input === null || typeof input !== "object" || Array.isArray(input))
    return null;
  const body = /** @type {Record<string,unknown>} */ (input);
  const options = body.options;
  if (!Array.isArray(options) || options.length < 2) return null;
  const isIndex = (/** @type {unknown} */ i) =>
    typeof i === "number" &&
    Number.isInteger(i) &&
    i >= 0 &&
    i < options.length;
  if (!formatFields.some((k) => Object.hasOwn(body, k))) {
    return typeof body.answerIndex === "number" && isIndex(body.answerIndex)
      ? {
          selectionKind: "single",
          answerIndices: [body.answerIndex],
          fields: { answerIndex: body.answerIndex },
        }
      : null;
  }
  if (
    body.formatVersion !== ITEM_FORMAT_VERSION ||
    Object.hasOwn(body, "answerIndex") ||
    options.length > 12
  )
    return null;
  const selectionKind = body.selectionKind;
  if (selectionKind !== "single" && selectionKind !== "multiple") return null;
  for (const option of options) {
    if (
      option === null ||
      typeof option !== "object" ||
      Array.isArray(option) ||
      typeof option.text !== "string" ||
      !option.text.trim() ||
      typeof option.rationale !== "string" ||
      !option.rationale.trim()
    )
      return null;
  }
  const answerIndices = body.answerIndices;
  if (
    !Array.isArray(answerIndices) ||
    answerIndices.length >= options.length ||
    (selectionKind === "single"
      ? answerIndices.length !== 1
      : answerIndices.length < 2)
  )
    return null;
  for (let pos = 0; pos < answerIndices.length; pos++) {
    const i = answerIndices[pos];
    if (!isIndex(i) || (pos > 0 && i <= answerIndices[pos - 1])) return null;
  }
  return {
    selectionKind,
    answerIndices,
    fields: {
      formatVersion: ITEM_FORMAT_VERSION,
      selectionKind,
      answerIndices,
    },
  };
}

/**
 * Local/fixture exact-set result: null for malformed keys or selections, false
 * for a well-formed different set. PostgreSQL independently grades real attempts.
 * @param {unknown} body
 * @param {unknown} selected
 * @returns {boolean|null}
 */
export function selectionMatches(body, selected) {
  const answer = authoredAnswer(body);
  if (!answer || !Array.isArray(selected) || !selected.length) return null;
  if (answer.selectionKind === "single" && selected.length !== 1) return null;
  const optionCount = /** @type {{options:unknown[]}} */ (body).options.length;
  for (const i of selected)
    if (!Number.isInteger(i) || i < 0 || i >= optionCount) return null;
  if (new Set(selected).size !== selected.length) return null;
  return (
    answer.answerIndices.length === selected.length &&
    answer.answerIndices.every((i) => selected.includes(i))
  );
}
