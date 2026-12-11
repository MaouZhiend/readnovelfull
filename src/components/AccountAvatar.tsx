import { useEffect, useMemo, useState } from 'react';
import type { Author, DiceBearStyleId, UserAccount, UserRole } from '../types';
import { getDiceBearAvatarUri } from '../utils/avatar';

type AvatarSize = 'xs' | 'sm' | 'md' | 'lg' | 'xl';

const SIZE_CLASSES: Record<AvatarSize, string> = {
  xs: 'h-5 w-5',
  sm: 'h-7 w-7',
  md: 'h-9 w-9',
  lg: 'h-12 w-12',
  xl: 'h-14 w-14',
};

interface AccountAvatarProps {
  user?: Pick<UserAccount, 'id' | 'name' | 'email' | 'role' | 'avatarStyle' | 'avatarSeed'> | null;
  author?: Pick<Author, 'id' | 'name' | 'avatarUrl' | 'avatarStyle' | 'avatarSeed'> | null;
  name?: string;
  seed?: string;
  style?: DiceBearStyleId | string | null;
  role?: UserRole;
  size?: AvatarSize;
  rounded?: 'full' | 'xl';
  className?: string;
}

export function AccountAvatar({
  user,
  author,
  name,
  seed,
  style,
  role,
  size = 'md',
  rounded = 'full',
  className = '',
}: AccountAvatarProps) {
  const [imageError, setImageError] = useState(false);

  const resolvedName = name || user?.name || author?.name || 'User';
  const resolvedRole = role || user?.role || (author ? 'author' : 'reader');
  const resolvedStyle = style || user?.avatarStyle || author?.avatarStyle;
  const resolvedSeed =
    seed ||
    user?.avatarSeed ||
    user?.id ||
    user?.email ||
    author?.avatarSeed ||
    author?.id ||
    resolvedName;

  const customImageUrl =
    !user && !style && !author?.avatarStyle && author?.avatarUrl?.trim()
      ? author.avatarUrl.trim()
      : '';

  useEffect(() => {
    setImageError(false);
  }, [customImageUrl]);

  const diceBearUri = useMemo(
    () =>
      getDiceBearAvatarUri({
        seed: resolvedSeed,
        style: resolvedStyle,
        role: resolvedRole,
      }),
    [resolvedSeed, resolvedStyle, resolvedRole]
  );

  const src = customImageUrl && !imageError ? customImageUrl : diceBearUri;
  const radiusClass = rounded === 'xl' ? 'rounded-2xl' : 'rounded-full';

  return (
    <img
      src={src}
      alt={`${resolvedName} avatar`}
      onError={() => setImageError(true)}
      className={`${SIZE_CLASSES[size]} ${radiusClass} shrink-0 border border-slate-200 bg-slate-100 object-cover dark:border-slate-700 dark:bg-slate-800 ${className}`}
    />
  );
}
