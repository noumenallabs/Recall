import { authoredAnswer } from "./exam-format.mjs";
export type ReviewEntry = {
  id: string;
  versionId: string;
  type: string;
  tier: string;
  title: string;
  flag: string;
  text: string;
  blocks?: { label: string; text: string }[];
  options?: { label: string; text: string }[];
  anchors: { label: string; url: string; locator?: string }[];
};
function safeAnchor(value: unknown) {
  if (!value || typeof value !== "object") return null;
  const v = value as { label?: unknown; url?: unknown; locator?: unknown };
  if (typeof v.url !== "string" || v.url.length > 2048) return null;
  try {
    const u = new URL(v.url);
    if (u.protocol === "https:" && !u.username && !u.password)
      return {
        label: typeof v.label === "string" ? v.label.slice(0, 120) : u.hostname,
        url: u.href,
        locator:
          typeof v.locator === "string" ? v.locator.slice(0, 240) : undefined,
      };
  } catch {}
  return null;
}
export function decodeQueue(input: unknown): ReviewEntry[] {
  if (!Array.isArray(input)) throw Error("Unexpected review queue response");
  return input.map((row) => {
    if (
      !row ||
      typeof row.item_id !== "string" ||
      typeof row.version_id !== "string" ||
      !["question", "note"].includes(row.kind) ||
      !["A", "B", "C"].includes(row.tier)
    )
      throw Error("Unexpected review entry");
    const body = row.body as Record<string, unknown> | null;
    const anchors = (Array.isArray(body?.anchors) ? body.anchors : [])
      .slice(0, 30)
      .flatMap((v: unknown) => {
        const a = safeAnchor(v);
        return a ? [a] : [];
      });
    const key = row.kind === "question" ? authoredAnswer(body) : null;
    const format =
      key && body?.formatVersion === 1
        ? "Versioned " +
          (key.selectionKind === "multiple"
            ? "multiple selection"
            : "single selection") +
          " · clinician review required"
        : null;
    const keyedChoices = key?.answerIndices
      .map((i) => (i < 26 ? String.fromCharCode(65 + i) : "Option " + (i + 1)))
      .join(", ");
    const fields = [
      ["Stem", body?.stem ?? body?.prompt],
      ["Concept note", body?.note ?? body?.summary],
      ["Question format", format],
      ["Answer key", keyedChoices ?? body?.answer ?? body?.correctOption],
      ["Rationale", body?.rationale ?? body?.explanation],
    ] as const;
    const blocks = fields.flatMap(([label, value]) =>
      typeof value === "string" && value.trim() ? [{ label, text: value }] : [],
    );
    const options = Array.isArray(body?.options)
      ? body.options.slice(0, 12).flatMap((value: unknown, index: number) => {
          const label = String.fromCharCode(65 + index);
          if (typeof value === "string") return [{ label, text: value }];
          if (!value || typeof value !== "object") return [];
          const o = value as { text?: unknown; rationale?: unknown };
          return typeof o.text === "string"
            ? [
                {
                  label,
                  text:
                    o.text +
                    (typeof o.rationale === "string" ? "\n" + o.rationale : ""),
                },
              ]
            : [];
        })
      : [];
    return {
      id: row.item_id,
      versionId: row.version_id,
      tier: row.tier,
      type: row.kind === "question" ? "Question" : "Concept note",
      title:
        typeof body?.title === "string" ? body.title : "Untitled review item",
      text: JSON.stringify(body ?? {}, null, 2),
      blocks,
      options,
      flag: anchors.length
        ? "Verify the cited evidence"
        : "No evidence links supplied",
      anchors,
    };
  });
}
