import { useLibrary } from '../stores/library';
import type { Playlist } from '../types';
import { Cover } from './Cover';

/** Своя картинка, коллаж из четырёх обложек или одна обложка. */
export function PlaylistCover({ playlist }: { playlist: Playlist }) {
  const tracks = useLibrary((s) => s.tracks);
  if (playlist.coverId) return <Cover coverId={playlist.coverId} seed={playlist.name} />;
  const seen = new Set<string>();
  const list = playlist.trackIds.map((id) => tracks[id]).filter((t) => {
    const key = t?.coverId ?? t?.artwork;
    return key && !seen.has(key) && seen.add(key);
  });
  if (list.length < 4) return <Cover src={list[0]?.artwork} coverId={list[0]?.coverId} seed={playlist.name} />;
  return <span className="cover mosaic">{list.slice(0, 4).map((t) => <Cover key={t.id} src={t.artwork} coverId={t.coverId} seed={t.title} />)}</span>;
}
