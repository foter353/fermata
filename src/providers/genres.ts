export interface Genre { id: string; name: string; deezer: number; audius: string; tone: string }

export const GENRES: Genre[] = [
  { id: 'pop', name: 'Поп', deezer: 132, audius: 'Pop', tone: '#e2415f' },
  { id: 'hiphop', name: 'Хип-хоп', deezer: 116, audius: 'Hip-Hop/Rap', tone: '#c9772b' },
  { id: 'rock', name: 'Рок', deezer: 152, audius: 'Rock', tone: '#a8322d' },
  { id: 'electronic', name: 'Электроника', deezer: 106, audius: 'Electronic', tone: '#3b63d6' },
  { id: 'dance', name: 'Танцевальная', deezer: 113, audius: 'House', tone: '#8a45c4' },
  { id: 'alternative', name: 'Альтернатива', deezer: 85, audius: 'Alternative', tone: '#4b7a52' },
  { id: 'rnb', name: 'R&B', deezer: 165, audius: 'R&B/Soul', tone: '#7a3d5c' },
  { id: 'jazz', name: 'Джаз', deezer: 129, audius: 'Jazz', tone: '#8c6a34' },
  { id: 'classical', name: 'Классика', deezer: 98, audius: 'Classical', tone: '#51607a' },
  { id: 'metal', name: 'Метал', deezer: 464, audius: 'Metal', tone: '#4a4a52' },
  { id: 'folk', name: 'Фолк', deezer: 466, audius: 'Folk', tone: '#6f7a3a' },
  { id: 'reggae', name: 'Регги', deezer: 144, audius: 'Reggae', tone: '#2f8a68' },
  { id: 'films', name: 'Кино и игры', deezer: 173, audius: 'Soundtrack', tone: '#2f6f86' },
  { id: 'lofi', name: 'Лоу-фай', deezer: 0, audius: 'Lo-Fi', tone: '#8b6a9c' },
];
