/** Приводит строку к виду для сравнения: без регистра, знаков и диакритики. */
export const norm = (s: string) =>
  s.toLowerCase().replace(/ё/g, 'е').normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

/** «Песня (feat. X) [Remastered]» → «песня» */
export const normTitle = (s: string) => norm(s.replace(/[([].*?[)\]]/g, ' ').replace(/\b(feat|ft)\.?\s.*$/i, ' ')) || norm(s);

export function matchScore(query: string, title: string, artist: string): number {
  const q = norm(query);
  const t = norm(title);
  const a = norm(artist);
  if (!q) return 0;
  if (t === q || `${a} ${t}` === q || `${t} ${a}` === q) return 100;
  if (a === q) return 100; // искали исполнителя: порядок его песен решает сам каталог
  if (normTitle(title) === q) return 90;
  if (t.startsWith(`${q} `)) return 70;
  const words = `${t} ${a}`.split(' ');
  const parts = q.split(' ');
  if (parts.every((p) => words.includes(p))) return 65;
  // Последнее слово могли не дописать: «numb» находит и «number», но ниже точных совпадений.
  const hits = parts.filter((p) => words.some((w) => w.startsWith(p))).length;
  if (hits === parts.length) return 40;
  return hits / parts.length > 0.6 ? 25 : 0;
}

export const isExact = (query: string, title: string, artist: string): 'full' | 'title' | null => {
  const q = norm(query);
  const a = norm(artist);
  for (const t of [norm(title), normTitle(title)]) {
    if (`${a} ${t}` === q || `${t} ${a}` === q) return 'full';
  }
  return norm(title) === q || normTitle(title) === q ? 'title' : null;
};

export const plural = (n: number, one: string, few: string, many: string) => {
  const m10 = n % 10;
  const m100 = n % 100;
  const word = m10 === 1 && m100 !== 11 ? one : m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14) ? few : many;
  return `${n.toLocaleString('ru')} ${word}`;
};
export const songs = (n: number) => plural(n, 'песня', 'песни', 'песен');

export const time = (sec: number) => {
  if (!Number.isFinite(sec) || sec < 0) sec = 0;
  const s = Math.floor(sec);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const ss = String(s % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${ss}` : `${m}:${ss}`;
};

export const bytes = (n: number) => {
  if (n < 1024) return `${n} Б`;
  const units = ['КБ', 'МБ', 'ГБ'];
  let i = -1;
  do { n /= 1024; i++; } while (n >= 1024 && i < 2);
  return `${n.toLocaleString('ru', { maximumFractionDigits: n < 10 ? 1 : 0 })} ${units[i]}`;
};

export const date = (ms: number) => {
  const d = new Date(ms);
  const sameYear = d.getFullYear() === new Date().getFullYear();
  return d.toLocaleDateString('ru', { day: 'numeric', month: 'short', ...(sameYear ? {} : { year: 'numeric' }) });
};

export const hash = (s: string) => {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
};
