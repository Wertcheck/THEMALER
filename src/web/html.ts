/** Tiny auto-escaping HTML template helper. */
export class Raw {
  value: string;
  constructor(value: string) { this.value = value; }
  toString() { return this.value; }
}

export const raw = (value: string) => new Raw(value);

const escape = (value: string) =>
  value.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

type Part = Raw | string | number | false | null | undefined | Part[];

const render = (part: Part): string => {
  if (Array.isArray(part)) return part.map(render).join('');
  if (part instanceof Raw) return part.value;
  if (part === false || part === null || part === undefined) return '';
  return escape(String(part));
};

export function html(strings: TemplateStringsArray, ...parts: Part[]): Raw {
  return new Raw(strings.reduce((out, s, i) => out + s + (i < parts.length ? render(parts[i]) : ''), ''));
}
