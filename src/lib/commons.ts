import type { Credit } from '../types';

/** Поиск свободных изображений в Wikimedia Commons. Это единственное, за чем приложение обращается в интернет. */
export interface Picture { id: string; thumb: string; full: string; credit: Credit }

export const TOPICS: [string, string][] = [
  ['Мечети', 'mosque architecture'], ['Купола', 'mosque dome interior'], ['Минареты', 'minaret'], ['Арабески', 'arabesque ornament islamic'], ['Геометрия', 'islamic geometric pattern'],
  ['Изразцы', 'iznik tile'], ['Мукарны', 'muqarnas'], ['Каллиграфия', 'islamic calligraphy'], ['Полумесяц', 'crescent moon sky'], ['Фонари', 'ramadan lantern'],
  ['Альгамбра', 'alhambra palace'], ['Пустыня', 'desert dunes'], ['Звёздное небо', 'starry night desert'], ['Оазис', 'oasis palm'], ['Сады', 'islamic garden'],
];

interface Info { url: string; thumburl?: string; width: number; height: number; mime: string; descriptionurl: string; extmetadata: Record<string, { value: string } | undefined> }
interface Page { pageid: number; title: string; index: number; imageinfo?: Info[] }

const FREE = /^(cc0|public domain|pd\b|cc by(-sa)?[ -]\d)/i;
const plain = (html?: string) => html && new DOMParser().parseFromString(html, 'text/html').body.textContent!.replace(/\s+/g, ' ').trim().slice(0, 120);
const size = (url: string, px: number) => url.replace(/\/\d+px-/, `/${px}px-`).split('?')[0];

export async function findPictures(query: string, offset: number, signal: AbortSignal): Promise<{ list: Picture[]; next: number | null }> {
  const params = new URLSearchParams({
    action: 'query', format: 'json', formatversion: '2', origin: '*', generator: 'search', gsrsearch: `${query} filetype:bitmap fileres:>700`, gsrnamespace: '6', gsrlimit: '24', gsroffset: String(offset),
    prop: 'imageinfo', iiprop: 'url|size|mime|extmetadata', iiurlwidth: '330', iiextmetadatafilter: 'LicenseShortName|LicenseUrl|Artist|ObjectName', uselang: 'ru',
  });
  const ask = () => fetch(`https://commons.wikimedia.org/w/api.php?${params}`, { signal }).catch((e) => {
    if (signal.aborted) throw e;
    throw new Error(navigator.onLine ? 'Wikimedia Commons не отвечает. Попробуйте через минуту' : 'Нет подключения к интернету');
  });
  let res = await ask();
  // Сервер просит подождать — ждём столько, сколько он сказал, и пробуем ещё раз.
  for (let i = 0; res.status === 429 && i < 2 && !signal.aborted; i++) {
    await new Promise((ok) => setTimeout(ok, Math.min(12, Number(res.headers.get('retry-after')) || 4) * 1000));
    if (!signal.aborted) res = await ask();
  }
  if (res.status === 429) throw new Error('Слишком много запросов подряд. Подождите минуту');
  if (!res.ok) throw new Error(`Wikimedia Commons ответил ошибкой ${res.status}`);
  const body = (await res.json()) as { query?: { pages?: Page[] }; continue?: { gsroffset?: number } };
  const list = (body.query?.pages ?? []).sort((a, b) => a.index - b.index).flatMap((p): Picture[] => {
    const i = p.imageinfo?.[0];
    const license = i?.extmetadata.LicenseShortName?.value ?? '';
    if (!i?.thumburl || !/jpeg|png|webp/.test(i.mime) || !FREE.test(license)) return [];
    return [{
      id: String(p.pageid), thumb: i.thumburl, full: i.width > 960 ? size(i.thumburl, 960) : i.url,
      credit: { title: p.title.replace(/^[^:]+:|\.\w+$/g, '').replace(/_/g, ' '), author: plain(i.extmetadata.Artist?.value), license, licenseUrl: i.extmetadata.LicenseUrl?.value, source: 'Wikimedia Commons', page: i.descriptionurl },
    }];
  });
  return { list, next: body.continue?.gsroffset ?? null };
}

export async function loadPicture(p: Picture): Promise<Blob> {
  let busy = false;
  for (const url of [p.full, p.full, p.thumb, p.thumb]) {
    const res = await fetch(url).catch(() => null);
    if (res?.ok) return res.blob();
    busy ||= res?.status === 429;
    if (res?.status === 429) await new Promise((ok) => setTimeout(ok, Math.min(8, Number(res.headers.get('retry-after')) || 3) * 1000));
  }
  throw new Error(!navigator.onLine ? 'Нет подключения к интернету' : busy ? 'Wikimedia просит подождать. Попробуйте через минуту' : 'Не удалось загрузить картинку');
}
