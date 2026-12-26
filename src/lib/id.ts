export const newId = (prefix: string) => `${prefix}:${crypto.randomUUID?.() ?? Date.now().toString(36) + Math.random().toString(36).slice(2)}`;
export const printOf = (f: { name: string; size: number }) => `${f.name}|${f.size}`;
