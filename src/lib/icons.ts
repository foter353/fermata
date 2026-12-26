export interface AppIcon { id: string; name: string }

/** Файлы лежат в public/icons: svg для показа, png и манифест — для установки на экран телефона. */
export const ICONS: AppIcon[] = [
  { id: 'gold', name: 'Золотой месяц' }, { id: 'crescent', name: 'Белый месяц' }, { id: 'emerald', name: 'Изумрудная звезда' }, { id: 'mosaic', name: 'Мозаика' },
  { id: 'arch', name: 'Михраб' }, { id: 'mosque', name: 'Мечеть ночью' }, { id: 'noon', name: 'Буква нун' }, { id: 'pearl', name: 'Жемчужная розетка' }, { id: 'fermata', name: 'Фермата' },
];
export const iconUrl = (id: string) => `./icons/${id}.svg`;

/** Ссылки в <head>: по ним телефон берёт иконку в момент добавления на экран «Домой». То же делает boot.js до запуска. */
export function applyIcon(id: string) {
  const known = ICONS.some((i) => i.id === id) ? id : ICONS[0].id;
  for (const [rel, file] of [['icon', `${known}.svg`], ['apple-touch-icon', `${known}-180.png`], ['manifest', `${known}.webmanifest`]]) {
    const el = document.querySelector<HTMLLinkElement>(`link[rel="${rel}"]`);
    if (el && !el.href.endsWith(`/icons/${file}`)) el.href = `./icons/${file}`;
  }
}
