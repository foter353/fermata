const P = {
  play: 'M7.8 5.6v12.8a.9.9 0 0 0 1.4.75l9.6-6.4a.9.9 0 0 0 0-1.5L9.2 4.85a.9.9 0 0 0-1.4.75z',
  pause: 'M7 5.2h1.8a1 1 0 0 1 1 1v11.6a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1V6.2a1 1 0 0 1 1-1zM15.2 5.2H17a1 1 0 0 1 1 1v11.6a1 1 0 0 1-1 1h-1.8a1 1 0 0 1-1-1V6.2a1 1 0 0 1 1-1z',
  next: 'M5.5 6.6v10.8a.8.8 0 0 0 1.25.66l7.9-5.4a.8.8 0 0 0 0-1.32l-7.9-5.4a.8.8 0 0 0-1.25.66zM18.8 5.8v12.4',
  prev: 'M18.5 6.6v10.8a.8.8 0 0 1-1.25.66l-7.9-5.4a.8.8 0 0 1 0-1.32l7.9-5.4a.8.8 0 0 1 1.25.66zM5.2 5.8v12.4',
  crop: 'M7 3.5V17h13.5M3.5 7H17v13.5', rotate: 'M5 12a7 7 0 1 0 2.2-5.1M5 4.5V8h3.5', flip: 'M12 4v16M9 8l-5 8h5zM15 8l5 8h-5z', swap: 'M4.5 8.5h13m0 0-3.5-3.5M17.5 8.5 14 12M19.5 15.5h-13m0 0L10 12m-3.5 3.5L10 19',
  palette: 'M12 4a8 8 0 1 0 0 16c1.2 0 1.7-.8 1.5-1.8-.3-1.5.5-2.4 2-2.4h2.2c1.5 0 2.3-1 2.3-2.6C20 7.9 16.4 4 12 4zM8 11.5h.01M10.5 8h.01M14.5 8.5h.01',
  globe: 'M12 4a8 8 0 1 0 0 16 8 8 0 0 0 0-16zM4.5 12h15M12 4c-5 5-5 11 0 16M12 4c5 5 5 11 0 16', archive: 'M4.5 5h15v4h-15zM6 9v10h12V9M10 13h4', shield: 'M12 4l7 2.5v5c0 4-2.8 7-7 8.5-4.2-1.5-7-4.5-7-8.5v-5z',
  square: 'M5 5h14v14H5z', rounded: 'M9 5h6a4 4 0 0 1 4 4v6a4 4 0 0 1-4 4H9a4 4 0 0 1-4-4V9a4 4 0 0 1 4-4z', circle: 'M12 5a7 7 0 1 0 0 14 7 7 0 0 0 0-14z', arch: 'M6 20V11.5C6 8.5 10 7.5 12 4c2 3.5 6 4.5 6 7.5V20z', frame: 'M5 5h14v14H5zM8 8h8v8H8z', shadow: 'M5 5h11v11H5zM8 19h11V8',
  star: 'M12 4l1.9 3.4L17.7 6.3l-1.1 3.8L20 12l-3.4 1.9 1.1 3.8-3.8-1.1L12 20l-1.9-3.4-3.8 1.1 1.1-3.8L4 12l3.4-1.9-1.1-3.8 3.8 1.1z', textS: 'M8 17l4-10 4 10M9.3 14h5.4', auto: 'M6 18l6-14 6 14M8 13.5h8', bolt: 'M13 4 6 13.5h5L10.5 20 18 10.5h-5z',
  menu: 'M4.5 8.5h15M4.5 15.5h9', settings: 'M12 3.6 19.2 7.8v8.4L12 20.4l-7.2-4.2V7.8zM12 9.3a2.7 2.7 0 1 0 0 5.4 2.7 2.7 0 0 0 0-5.4z',
  sun: 'M12 8.2a3.8 3.8 0 1 0 0 7.6 3.8 3.8 0 0 0 0-7.6zM12 3.5v1.5M12 19v1.5M3.5 12H5M19 12h1.5M6 6l1 1M17 17l1 1M18 6l-1 1M7 17l-1 1',
  device: 'M5 5.5h14a1 1 0 0 1 1 1v8.5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V6.5a1 1 0 0 1 1-1zM9 19.5h6M12 16v3.5',
  image: 'M5.5 5h13A1.5 1.5 0 0 1 20 6.5v11a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 17.5v-11A1.5 1.5 0 0 1 5.5 5zM4.5 16.5 9 12l3.5 3.5 2.5-2.5 4.5 4.5M15 9.2h.010',
  tree: 'M12 20.5v-5M12 3.5l4.8 6h-2.3l3.5 6H6l3.5-6H7.2z', q1: 'M7 18.5v-4', q2: 'M7 18.5v-4M12 18.5V10', q3: 'M7 18.5v-4M12 18.5V10M17 18.5v-13',
  home: 'M4 10.5 12 4l8 6.5V19a1 1 0 0 1-1 1h-4.5v-5.5h-5V20H5a1 1 0 0 1-1-1z',
  search: 'M10.8 4.5a6.3 6.3 0 1 0 0 12.6 6.3 6.3 0 0 0 0-12.6zM15.4 15.4 20 20',
  library: 'M5 4.5v15M9.5 4.5v15M14 5.2l4.6 14',
  download: 'M12 4v11m0 0 4.5-4.5M12 15l-4.5-4.5M5 19.5h14',
  profile: 'M12 4.2a3.9 3.9 0 1 0 0 7.8 3.9 3.9 0 0 0 0-7.8zM4.8 20c.6-3.6 3.5-5.4 7.2-5.4s6.6 1.8 7.2 5.4',
  plus: 'M12 5v14M5 12h14', check: 'M5 12.5 10 17.5 19 7.5', close: 'M6 6l12 12M18 6 6 18',
  back: 'M14.5 5 7.5 12l7 7', down: 'M5 9l7 7 7-7', right: 'M9.5 5l7 7-7 7',
  heart: 'M12 19.6S4.2 15 4.2 9.4A4.2 4.2 0 0 1 12 7.2a4.2 4.2 0 0 1 7.8 2.2C19.8 15 12 19.6 12 19.6z',
  shuffle: 'M4 7h2.5c4.5 0 6 10 10.5 10h3m0 0-2.7-2.7M20 17l-2.7 2.7M4 17h2.5c1.5 0 2.6-1.1 3.5-2.6M13 9.6C14 8 15.2 7 17 7h3m0 0-2.7-2.7M20 7l-2.7 2.7',
  repeat: 'M5 11.5V10a3 3 0 0 1 3-3h11m0 0-2.8-2.8M19 7l-2.8 2.8M19 12.5V14a3 3 0 0 1-3 3H5m0 0 2.8-2.8M5 17l2.8 2.8',
  queue: 'M4 6.5h16M4 12h10M4 17.5h10M17.5 11.5v6l4-3z',
  volume: 'M4.5 9.8v4.4h3l4.5 3.8V6L7.5 9.8zM15.5 9.3a4 4 0 0 1 0 5.4M18 6.8a7.5 7.5 0 0 1 0 10.4',
  mute: 'M4.5 9.8v4.4h3l4.5 3.8V6L7.5 9.8zM16 10l4.5 4.5M20.5 10 16 14.5',
  playlist: 'M4 6.5h12M4 11.5h12M4 16.5h7M19 9v8.2M19 9l2.5 1M16.8 15.2a2.2 2.2 0 1 0 0 4.4 2.2 2.2 0 0 0 0-4.4z',
  folder: 'M4 7a1.5 1.5 0 0 1 1.5-1.5h4l2 2.3h7A1.5 1.5 0 0 1 20 9.3v8.2a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 17.5z',
  file: 'M7 4h6.5L18 8.5V20H7zM13.5 4v4.5H18', edit: 'M5 19l.8-3.8L16 5l3 3L8.8 18.2z', trash: 'M5 7h14M9.5 7V4.5h5V7M7 7l.8 12.5h8.4L17 7',
  external: 'M10 6H5.5v12.5H18V14M13.5 5H19v5.5M19 5l-8 8', clock: 'M12 4.5a7.5 7.5 0 1 0 0 15 7.5 7.5 0 0 0 0-15zM12 8v4.3l2.8 1.7',
  album: 'M12 4a8 8 0 1 0 0 16 8 8 0 0 0 0-16zM12 10a2 2 0 1 0 0 4 2 2 0 0 0 0-4z', grip: 'M5 9.5h14M5 14.5h14', retry: 'M19 12a7 7 0 1 1-2.2-5.1M19 4.5V8h-3.5',
  sort: 'M7 5v14m0 0-3-3m3 3 3-3M14 7h6M14 12h4.5M14 17h3', moon: 'M19.5 14.2A8 8 0 0 1 9.8 4.5a8 8 0 1 0 9.7 9.7z', save: 'M12 15V4m0 0L8 8m4-4 4 4M5 13v6.5h14V13',
  next2: 'M4 7h11M4 12h7M4 17h7M15 11v7l5.5-3.5z', music: 'M9 17.5V6l10-2v11.5M9 17.5a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0zM19 15.5a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0z',
} as const;
const F = {
  more: 'M6 10.2a1.8 1.8 0 1 0 0 3.6 1.8 1.8 0 0 0 0-3.6zM12 10.2a1.8 1.8 0 1 0 0 3.6 1.8 1.8 0 0 0 0-3.6zM18 10.2a1.8 1.8 0 1 0 0 3.6 1.8 1.8 0 0 0 0-3.6z',
  heartOn: P.heart,
} as const;

export type IconName = keyof typeof P | keyof typeof F;

export function Icon({ name, size = 24 }: { name: IconName; size?: number }) {
  const solid = name in F;
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true" fill={solid ? 'currentColor' : 'none'} stroke={solid ? 'none' : 'currentColor'} strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
      <path d={solid ? F[name as keyof typeof F] : P[name as keyof typeof P]} />
    </svg>
  );
}

/** Знак: фермата, музыкальный символ «задержись». */
export const Logo = ({ size = 32 }: { size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 40 40" aria-hidden="true"><circle cx="20" cy="20" r="19.5" fill="rgb(255 255 255 / .1)" stroke="currentColor" strokeOpacity=".22" /><path d="M9.5 24a10.5 10.5 0 0 1 21 0" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" /><circle cx="20" cy="23.5" r="2.7" fill="currentColor" /></svg>
);
