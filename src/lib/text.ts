/** Приводит строку к виду для сравнения: без регистра, знаков и диакритики. */
export const norm = (s: string) =>
  s.toLowerCase().replace(/ё/g, 'е').normalize('NFKD').replace(/[\u0300-\u036f\u064b-\u0652]/g, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

const LAT: Record<string, string> = {
  а: 'a', б: 'b', в: 'v', г: 'g', д: 'd', е: 'e', ж: 'zh', з: 'z', и: 'i', к: 'k', л: 'l', м: 'm', н: 'n', о: 'o', п: 'p', р: 'r', с: 's', т: 't', у: 'u', ф: 'f',
  х: 'h', ц: 'c', ч: 'ch', ш: 'sh', щ: 'sh', ъ: '', ы: 'y', ь: '', э: 'e', ю: 'yu', я: 'ya',
};
/** Ключ поиска: «нашид» находит и Nashid, а «Tala» — и «Таляа». Двойные буквы сжимаются. */
export const searchKey = (s: string) => norm(s).replace(/[а-я]/g, (c) => LAT[c] ?? c).replace(/(.)\1+/g, '$1');

export const plural = (n: number, one: string, few: string, many: string) => {
  const m10 = n % 10;
  const m100 = n % 100;
  const word = m10 === 1 && m100 !== 11 ? one : m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14) ? few : many;
  return `${n.toLocaleString('ru')} ${word}`;
};
export const songs = (n: number) => plural(n, 'нашид', 'нашида', 'нашидов');

export const time = (sec: number) => {
  if (!Number.isFinite(sec) || sec < 0) sec = 0;
  const s = Math.floor(sec);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const ss = String(s % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${ss}` : `${m}:${ss}`;
};
export const span = (sec: number) => {
  const m = Math.round(sec / 60);
  return m < 1 ? 'меньше минуты' : m >= 60 ? `${Math.floor(m / 60)} ч ${m % 60} мин` : `${m} мин`;
};

export const bytes = (n: number) => {
  if (n < 1024) return `${n} Б`;
  const units = ['КБ', 'МБ', 'ГБ'];
  let i = -1;
  do { n /= 1024; i++; } while (n >= 1024 && i < 2);
  return `${n.toLocaleString('ru', { maximumFractionDigits: n < 10 ? 1 : 0 })} ${units[i]}`;
};
