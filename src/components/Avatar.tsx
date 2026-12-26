import { useCover } from '../lib/covers';
import { useSettings } from '../stores/settings';
import { Icon } from './Icon';

export const AVATAR = 'avatar';
export function Avatar({ size }: { size: number }) {
  const name = useSettings((s) => s.name);
  const url = useCover(AVATAR);
  return <span className="avatar" style={{ width: size, height: size, fontSize: size * 0.42 }}>{url ? <img src={url} alt="" /> : name ? name[0].toUpperCase() : <Icon name="profile" size={size * 0.6} />}</span>;
}
