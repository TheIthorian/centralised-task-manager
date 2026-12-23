/** Puts values into a line of copy written with `{name}` gaps. */
export function fill({ text, values }: { text: string; values: Record<string, string | number> }): string {
    return text.replace(/\{(\w+)\}/g, (gap, name: string) => String(values[name] ?? gap));
}
