import React from 'react';

interface BrandIconProps {
  size?: 'sm' | 'md' | 'lg' | 'xl';
  className?: string;
}

export const BrandIcon: React.FC<BrandIconProps> = ({ size = 'md', className = '' }) => {
  const dimensions = {
    sm: 'w-8 h-8 rounded-lg',
    md: 'w-11 h-11 rounded-xl',
    lg: 'w-14 h-14 rounded-2xl',
    xl: 'w-20 h-20 rounded-2xl',
  }[size];

  return (
    <div
      className={`relative overflow-hidden bg-[#070B14] border border-amber-500/40 shrink-0 flex items-center justify-center shadow-lg shadow-black/60 ${dimensions} ${className}`}
    >
      <svg
        viewBox="0 0 64 64"
        className="w-full h-full p-1"
        aria-label="AI GDT Dragon vs Tiger Emblem"
        role="img"
      >
        <defs>
          <linearGradient id="dragonGrad" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#93C5FD" />
            <stop offset="40%" stopColor="#3B82F6" />
            <stop offset="100%" stopColor="#1E3A8A" />
          </linearGradient>
          <linearGradient id="tigerGrad" x1="1" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#FDE047" />
            <stop offset="45%" stopColor="#F59E0B" />
            <stop offset="100%" stopColor="#B45309" />
          </linearGradient>
          <linearGradient id="goldText" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stopColor="#FDE047" />
            <stop offset="50%" stopColor="#F59E0B" />
            <stop offset="100%" stopColor="#D97706" />
          </linearGradient>
          <radialGradient id="labAura" cx="50%" cy="45%" r="50%">
            <stop offset="0%" stopColor="#1E293B" stopOpacity="0.8" />
            <stop offset="100%" stopColor="#070B14" stopOpacity="1" />
          </radialGradient>
        </defs>

        {/* Dark Obsidian Hexagonal Bezel */}
        <rect width="64" height="64" rx="14" fill="url(#labAura)" />
        <rect
          x="1"
          y="1"
          width="62"
          height="62"
          rx="13"
          fill="none"
          stroke="#F59E0B"
          strokeWidth="1"
          strokeOpacity="0.3"
        />

        {/* Analytical Probability Grid Lines in background */}
        <path
          d="M8 32 H56 M32 8 V48 M16 20 L48 20 M16 40 L48 40"
          stroke="#334155"
          strokeWidth="0.5"
          strokeDasharray="2 2"
          opacity="0.6"
        />

        {/* 3D Blue Dragon Silhouette on the left facing right */}
        <path
          d="M10 38 C9 24, 18 13, 27 18 C23 21, 20 26, 23 30 C18 29, 14 33, 17 38 C14 39, 11 42, 12 45 C15 45, 17 43, 20 44 C22 41, 26 40, 28 35 C29 27, 24 23, 26 19 C24 16, 17 19, 14 26 C12 30, 11 35, 10 38 Z"
          fill="url(#dragonGrad)"
          filter="drop-shadow(0 2px 4px rgba(30, 58, 138, 0.5))"
        />
        {/* Dragon Eye / Horn highlight */}
        <circle cx="23" cy="20" r="1.2" fill="#E0F2FE" />
        <path d="M22 17 L25 13 L24 18 Z" fill="#93C5FD" />

        {/* 3D Gold/Orange Tiger Silhouette on the right facing left */}
        <path
          d="M54 38 C55 24, 46 13, 37 18 C41 21, 44 26, 41 30 C46 29, 50 33, 47 38 C50 39, 53 42, 52 45 C49 45, 47 43, 44 44 C42 41, 38 40, 36 35 C35 27, 40 23, 38 19 C40 16, 47 19, 50 26 C52 30, 53 35, 54 38 Z"
          fill="url(#tigerGrad)"
          filter="drop-shadow(0 2px 4px rgba(180, 83, 9, 0.5))"
        />
        {/* Tiger Eye / Ear highlight */}
        <circle cx="41" cy="20" r="1.2" fill="#FEF08A" />
        <path d="M42 17 L39 13 L40 18 Z" fill="#FDE047" />

        {/* Center Tension Spark / Convergence */}
        <circle cx="32" cy="26" r="2" fill="#F59E0B" opacity="0.8" />
        <path d="M28 26 L36 26" stroke="#FDE047" strokeWidth="1" strokeLinecap="round" />

        {/* Clear Professional "AI GDT" Lettering */}
        <text
          x="32"
          y="56"
          textAnchor="middle"
          fill="url(#goldText)"
          fontSize="9.5"
          fontWeight="800"
          fontFamily="Cinzel, Georgia, serif"
          letterSpacing="0.8"
        >
          AI GDT
        </text>
      </svg>
    </div>
  );
};

export const BrandBannerCard: React.FC = () => {
  return (
    <div className="relative overflow-hidden rounded-2xl border border-slate-800/90 bg-[#0B1120]">
      <div className="p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-5">
        <div className="flex items-start sm:items-center gap-4">
          <BrandIcon size="lg" />
          <div>
            <div className="flex items-center gap-2 text-xs text-amber-400/90 font-medium">
              <span>Statistical &amp; Mathematical Laboratory</span>
              <span aria-hidden="true">·</span>
              <span>Independent Analytical Engine</span>
            </div>
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-white font-display mt-0.5">
              AI GDT
            </h1>
            <p className="text-sm sm:text-base font-semibold text-slate-200">
              Dragon vs Tiger Analysis
            </p>
          </div>
        </div>

        <div className="border-t sm:border-t-0 sm:border-l border-slate-800/80 pt-3 sm:pt-0 sm:pl-6 max-w-sm text-xs text-slate-400 space-y-1">
          <div className="text-slate-300 font-semibold">Laboratory Verification Deck</div>
          <p className="leading-relaxed">
            Multi-module probability modeling, Markov state transitions, and real-time Next Round
            statistical signals.
          </p>
          <div className="text-[11px] text-amber-400/80 font-mono">
            Empirical data only · Statistical signals (non-guaranteed)
          </div>
        </div>
      </div>
    </div>
  );
};
