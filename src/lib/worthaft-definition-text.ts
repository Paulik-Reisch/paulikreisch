// Older responses ended with a labeled example. Only remove that explicit
// section; words like “beispielsweise” may be part of the definition itself.
export function withoutWorthaftExample(value: string): string {
  const example = /(?:^|\r?\n|[.!?](?=[ \t]))[ \t]*(?:[-*•][ \t]+)?(?:\*{1,2}|_{1,2})?(?:Beispiele?|Beispiels(?:atz|ätze))(?:\*{1,2}|_{1,2})?[ \t]*:[ \t]*(?:\*{1,2}|_{1,2})?/iu.exec(value);
  if (!example) return value.trim();
  const boundary = /^[.!?]/.test(example[0]) ? 1 : 0;
  return value.slice(0, example.index + boundary).trim();
}
