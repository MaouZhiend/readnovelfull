import { BookOpen } from 'lucide-react';
import { useState } from 'react';

interface CoverArtProps {
  src?: string;
  title: string;
  accent?: string;
  className?: string;
  compact?: boolean;
}

export function CoverArt({
  src,
  title,
  accent = '#1E3A5F',
  className = '',
  compact = false,
}: CoverArtProps) {
  const [failed, setFailed] = useState(false);

  if (src && !failed) {
    return (
      <div
        className={`relative overflow-hidden bg-slate-200 dark:bg-slate-800 ${className}`}
      >
        <img
          src={src}
          alt={title}
          referrerPolicy="no-referrer"
          loading="lazy"
          onError={() => setFailed(true)}
          className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
        />
      </div>
    );
  }

  return (
    <div
      className={`relative flex flex-col justify-between overflow-hidden p-3 text-white ${className}`}
      style={{
        background: `linear-gradient(155deg, ${accent} 0%, #0F172A 100%)`,
      }}
      aria-label={title}
    >
      <div className="flex items-center justify-between opacity-75">
        <BookOpen className={compact ? 'h-3.5 w-3.5' : 'h-4 w-4'} />
        <span className="font-mono text-[10px] tracking-wider uppercase opacity-80">
          Edition
        </span>
      </div>
      <div>
        <div className="mb-1.5 h-px w-6 bg-white/40" />
        <p
          className={`font-serif font-semibold leading-tight text-white ${
            compact ? 'line-clamp-2 text-[11px]' : 'line-clamp-3 text-sm'
          }`}
        >
          {title}
        </p>
      </div>
    </div>
  );
}
