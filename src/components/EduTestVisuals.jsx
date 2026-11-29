import React from 'react';

export function EduTestBrandLogo({ darkText = false, size = 'md' }) {
  const isLg = size === 'lg';
  return (
    <div className="inline-flex items-center gap-2.5 select-none">
      <svg
        className={isLg ? 'w-16 h-16 shrink-0 drop-shadow-[0_6px_14px_rgba(15,23,42,0.35)]' : 'w-12 h-12 shrink-0 drop-shadow-[0_4px_10px_rgba(15,23,42,0.35)]'}
        viewBox="0 0 130 120"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
      >
        <defs>
          <linearGradient id="logoBookBlue" x1="12" y1="84" x2="106" y2="112" gradientUnits="userSpaceOnUse">
            <stop stopColor="#3B82F6" />
            <stop offset="1" stopColor="#1D4ED8" />
          </linearGradient>
          <linearGradient id="logoBookPages" x1="20" y1="78" x2="98" y2="102" gradientUnits="userSpaceOnUse">
            <stop stopColor="#FFFFFF" />
            <stop offset="1" stopColor="#E0ECFF" />
          </linearGradient>
          <linearGradient id="logoHead" x1="34" y1="36" x2="86" y2="86" gradientUnits="userSpaceOnUse">
            <stop stopColor="#FFFFFF" />
            <stop offset="0.7" stopColor="#F1F5FF" />
            <stop offset="1" stopColor="#CBD8F5" />
          </linearGradient>
          <linearGradient id="logoCap" x1="22" y1="12" x2="96" y2="38" gradientUnits="userSpaceOnUse">
            <stop stopColor="#2563EB" />
            <stop offset="0.55" stopColor="#1E3A8A" />
            <stop offset="1" stopColor="#172554" />
          </linearGradient>
          <linearGradient id="logoVisor" x1="40" y1="45" x2="80" y2="75" gradientUnits="userSpaceOnUse">
            <stop stopColor="#0F172A" />
            <stop offset="1" stopColor="#1E293B" />
          </linearGradient>
        </defs>

        {/* Open glowing book underneath */}
        <path
          d="M14 91C30 84 46 87 58 97C70 87 86 84 102 91L98 106C84 100 70 103 58 112C46 103 32 100 18 106L14 91Z"
          fill="url(#logoBookBlue)"
        />
        <path
          d="M19 85C33 79 47 82 58 92C69 82 83 79 97 85L94 98C82 92 69 95 58 104C47 95 34 92 22 98L19 85Z"
          fill="url(#logoBookPages)"
        />
        <path
          d="M23 89C35 84 47 87 58 95C69 87 81 84 93 89"
          stroke="#F59E0B"
          strokeWidth="2.5"
          strokeLinecap="round"
        />

        {/* Ear pods */}
        <rect x="23" y="51" width="8" height="19" rx="4" fill="#38BDF8" />
        <rect x="85" y="51" width="8" height="19" rx="4" fill="#38BDF8" />

        {/* Robot head */}
        <rect
          x="29"
          y="37"
          width="58"
          height="46"
          rx="21"
          fill="url(#logoHead)"
          stroke="#1D4ED8"
          strokeWidth="2.5"
        />
        {/* Specular highlight */}
        <ellipse cx="46" cy="43" rx="10" ry="3.5" fill="#FFFFFF" opacity="0.85" />

        {/* Visor */}
        <rect x="37" y="45" width="42" height="30" rx="13" fill="url(#logoVisor)" />
        {/* Happy glowing eyes & smile */}
        <path d="M45 59C45 54.5 52 54.5 52 59" stroke="#38BDF8" strokeWidth="3.5" strokeLinecap="round" />
        <path d="M64 59C64 54.5 71 54.5 71 59" stroke="#38BDF8" strokeWidth="3.5" strokeLinecap="round" />
        <path d="M54 65.5C56.2 68.5 59.8 68.5 62 65.5" stroke="#38BDF8" strokeWidth="3" strokeLinecap="round" />

        {/* Graduation cap */}
        <polygon points="58,10 95,24 58,37 21,24" fill="url(#logoCap)" />
        <path d="M38 29V38C38 41.5 78 41.5 78 38V29" fill="#1D4ED8" />
        <line x1="27" y1="26" x2="27" y2="45" stroke="#FBBF24" strokeWidth="3" strokeLinecap="round" />
        <circle cx="27" cy="47" r="3.2" fill="#F59E0B" />

        {/* Checklist exam paper on the right */}
        <g transform="rotate(9 98 64)">
          <rect x="84" y="44" width="30" height="39" rx="5" fill="#FFFFFF" stroke="#2563EB" strokeWidth="2.4" />
          <path d="M90 54L93 57L98 51" stroke="#10B981" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
          <line x1="101" y1="54" x2="109" y2="54" stroke="#94A3B8" strokeWidth="2.2" strokeLinecap="round" />
          <path d="M90 64L93 67L98 61" stroke="#10B981" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
          <line x1="101" y1="64" x2="109" y2="64" stroke="#94A3B8" strokeWidth="2.2" strokeLinecap="round" />
          <path d="M90 74L93 77L98 71" stroke="#10B981" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
          <line x1="101" y1="74" x2="109" y2="74" stroke="#94A3B8" strokeWidth="2.2" strokeLinecap="round" />
        </g>

        {/* Little spark accents */}
        <line x1="94" y1="28" x2="99" y2="21" stroke="#FBBF24" strokeWidth="3" strokeLinecap="round" />
        <line x1="102" y1="35" x2="110" y2="31" stroke="#FBBF24" strokeWidth="3" strokeLinecap="round" />
      </svg>

      <div className="relative flex flex-col leading-none">
        <div className={`font-extrabold tracking-tight flex items-baseline ${isLg ? 'text-[30px]' : 'text-[22px]'}`}>
          <span className={darkText ? 'text-[#0A2E73]' : 'text-white'}>EduTest</span>
          <span className="text-transparent bg-clip-text bg-gradient-to-b from-[#FDE047] via-[#FBBF24] to-[#F59E0B] ml-1.5">
            AI
          </span>
        </div>
        {/* Signature golden swoosh curving under EduTest AI */}
        <svg
          className={isLg ? 'w-40 h-4 -mt-0.5' : 'w-[126px] h-3.5 -mt-0.5'}
          viewBox="0 0 140 18"
          fill="none"
          aria-hidden="true"
        >
          <defs>
            <linearGradient id="brandSwoosh" x1="6" y1="10" x2="136" y2="4" gradientUnits="userSpaceOnUse">
              <stop stopColor="#F59E0B" stopOpacity="0.2" />
              <stop offset="0.35" stopColor="#F59E0B" />
              <stop offset="0.8" stopColor="#FBBF24" />
              <stop offset="1" stopColor="#FDE047" />
            </linearGradient>
          </defs>
          <path
            d="M10 6C42 15.5 92 15 129 3.5C133 2.2 136 1.5 137 5"
            stroke="url(#brandSwoosh)"
            strokeWidth="3.2"
            strokeLinecap="round"
          />
        </svg>
      </div>
    </div>
  );
}

export function SidebarMascotRobot() {
  return (
    <div className="relative w-full pt-2 pb-1 flex flex-col items-center justify-end pointer-events-none select-none overflow-hidden">
      {/* Soft luminous blue wave glow behind the mascot inside sidebar */}
      <svg
        className="absolute bottom-0 inset-x-0 w-full h-36 pointer-events-none"
        viewBox="0 0 260 150"
        preserveAspectRatio="none"
        fill="none"
        aria-hidden="true"
      >
        <defs>
          <linearGradient id="sidebarWaveA" x1="0" y1="30" x2="260" y2="150" gradientUnits="userSpaceOnUse">
            <stop stopColor="#2563EB" stopOpacity="0.2" />
            <stop offset="1" stopColor="#38BDF8" stopOpacity="0.45" />
          </linearGradient>
          <linearGradient id="sidebarWaveB" x1="40" y1="70" x2="260" y2="150" gradientUnits="userSpaceOnUse">
            <stop stopColor="#1D4ED8" stopOpacity="0.35" />
            <stop offset="1" stopColor="#60A5FA" stopOpacity="0.55" />
          </linearGradient>
        </defs>
        <path
          d="M0 105C48 92 92 118 148 92C196 70 226 42 260 44V150H0V105Z"
          fill="url(#sidebarWaveA)"
        />
        <path
          d="M0 130C62 124 128 140 185 110C220 92 242 78 260 80V150H0V130Z"
          fill="url(#sidebarWaveB)"
        />
      </svg>

      {/* High-craft 3D-shaded cute robot reading a blue open book */}
      <svg
        className="relative z-10 w-[166px] h-[166px] animate-mascot-float drop-shadow-[0_14px_24px_rgba(2,14,48,0.5)]"
        viewBox="0 0 180 180"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
      >
        <defs>
          <linearGradient id="mHeadGrad" x1="46" y1="48" x2="128" y2="112" gradientUnits="userSpaceOnUse">
            <stop stopColor="#FFFFFF" />
            <stop offset="0.65" stopColor="#EFF4FF" />
            <stop offset="1" stopColor="#C4D6F8" />
          </linearGradient>
          <linearGradient id="mVisorGrad" x1="56" y1="62" x2="118" y2="102" gradientUnits="userSpaceOnUse">
            <stop stopColor="#091126" />
            <stop offset="1" stopColor="#162241" />
          </linearGradient>
          <linearGradient id="mCapTop" x1="36" y1="14" x2="128" y2="48" gradientUnits="userSpaceOnUse">
            <stop stopColor="#3B82F6" />
            <stop offset="0.5" stopColor="#1D4ED8" />
            <stop offset="1" stopColor="#172E7A" />
          </linearGradient>
          <linearGradient id="mCapBase" x1="56" y1="36" x2="116" y2="54" gradientUnits="userSpaceOnUse">
            <stop stopColor="#2563EB" />
            <stop offset="1" stopColor="#1E3A8A" />
          </linearGradient>
          <linearGradient id="mBookCover" x1="36" y1="114" x2="148" y2="170" gradientUnits="userSpaceOnUse">
            <stop stopColor="#38BDF8" />
            <stop offset="0.5" stopColor="#1D7AFC" />
            <stop offset="1" stopColor="#1D4ED8" />
          </linearGradient>
          <linearGradient id="mBookInner" x1="46" y1="112" x2="138" y2="152" gradientUnits="userSpaceOnUse">
            <stop stopColor="#FFFFFF" />
            <stop offset="1" stopColor="#DBEAFE" />
          </linearGradient>
          <linearGradient id="mBodyGrad" x1="54" y1="108" x2="122" y2="156" gradientUnits="userSpaceOnUse">
            <stop stopColor="#F8FAFC" />
            <stop offset="1" stopColor="#BFDBFE" />
          </linearGradient>
          <linearGradient id="mEarGrad" x1="0" y1="0" x2="0" y2="1">
            <stop stopColor="#60A5FA" />
            <stop offset="1" stopColor="#2563EB" />
          </linearGradient>
          <filter id="cyanGlow" x="-25%" y="-25%" width="150%" height="150%">
            <feGaussianBlur stdDeviation="1.8" result="blur" />
            <feMerge>
              <feMergeNode in="blur" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
        </defs>

        {/* Cheerful yellow spark marks top-right */}
        <path d="M126 30L132 16" stroke="#FACC15" strokeWidth="5.5" strokeLinecap="round" />
        <path d="M137 39L149 32" stroke="#FACC15" strokeWidth="5.5" strokeLinecap="round" />

        {/* Subtle blue neck shadow */}
        <ellipse cx="88" cy="112" rx="22" ry="8" fill="#1E3A8A" opacity="0.45" />

        {/* Torso / shoulders */}
        <path
          d="M52 118C52 106 66 102 88 102C110 102 124 106 124 118L130 154H46L52 118Z"
          fill="url(#mBodyGrad)"
        />
        {/* Blue collar rim */}
        <path d="M64 108C72 114 104 114 112 108" stroke="#3B82F6" strokeWidth="4" strokeLinecap="round" />

        {/* Ear pods */}
        <rect x="37" y="71" width="12" height="27" rx="6" fill="url(#mEarGrad)" />
        <rect x="40" y="75" width="4" height="10" rx="2" fill="#BAE6FD" opacity="0.7" />
        <rect x="127" y="71" width="12" height="27" rx="6" fill="url(#mEarGrad)" />
        <rect x="131" y="75" width="4" height="10" rx="2" fill="#BAE6FD" opacity="0.7" />

        {/* Robot head */}
        <rect x="45" y="48" width="86" height="64" rx="29" fill="url(#mHeadGrad)" />
        {/* Glossy forehead highlight */}
        <ellipse cx="76" cy="56" rx="18" ry="5" fill="#FFFFFF" opacity="0.9" />

        {/* Visor screen */}
        <rect x="55" y="60" width="66" height="42" rx="18" fill="url(#mVisorGrad)" />
        {/* Visor rim glare */}
        <path
          d="M65 65C74 62.5 98 62.5 109 65"
          stroke="#60A5FA"
          strokeWidth="1.5"
          strokeLinecap="round"
          opacity="0.35"
        />

        {/* Glowing happy curved eyes & cute smile */}
        <g filter="url(#cyanGlow)">
          <path d="M67 81C67 74.5 77 74.5 77 81" stroke="#38BDF8" strokeWidth="4.6" strokeLinecap="round" />
          <path d="M99 81C99 74.5 109 74.5 109 81" stroke="#38BDF8" strokeWidth="4.6" strokeLinecap="round" />
          <path d="M82 88.5C85.5 93 90.5 93 94 88.5" stroke="#38BDF8" strokeWidth="3.8" strokeLinecap="round" />
        </g>

        {/* Graduation cap tilted slightly */}
        <g transform="rotate(-6 88 34)">
          <path d="M58 38V49C58 54 114 54 114 49V38" fill="url(#mCapBase)" />
          <polygon points="86,14 134,31 86,47 38,31" fill="url(#mCapTop)" />
          {/* Cap subtle top highlight */}
          <polygon points="86,17 124,31 86,34 48,31" fill="#60A5FA" opacity="0.28" />
          {/* Gold button on top */}
          <ellipse cx="86" cy="30" rx="4.5" ry="2.5" fill="#FBBF24" />
          {/* Tassel hanging left */}
          <path d="M84 30C62 32 45 36 41 49L39 67" stroke="#FBBF24" strokeWidth="3.6" strokeLinecap="round" />
          <path d="M35 67H43L45 77C41 79 37 79 33 77L35 67Z" fill="#F59E0B" />
        </g>

        {/* Open vibrant blue book held in front */}
        <g>
          {/* Back cover */}
          <path
            d="M44 126C62 121 78 126 91 137C105 124 123 119 144 124L138 164C120 158 104 162 91 172C78 163 62 159 46 164L44 126Z"
            fill="url(#mBookCover)"
          />
          {/* White glowing pages on top */}
          <path
            d="M48 122C65 117 79 122 91 132C104 120 121 115 139 119L136 128C119 124 103 128 91 139C79 129 65 125 49 129L48 122Z"
            fill="url(#mBookInner)"
          />
          {/* Center spine line */}
          <path d="M91 137V170" stroke="#0C4A6E" strokeWidth="2.5" opacity="0.35" />
          {/* Subtle page shine */}
          <path d="M100 132C112 127 124 126 134 129" stroke="#BAE6FD" strokeWidth="2" strokeLinecap="round" opacity="0.7" />
        </g>

        {/* Cute white robot hands gripping the book */}
        <ellipse cx="47" cy="147" rx="11" ry="9" transform="rotate(-14 47 147)" fill="#FFFFFF" />
        <ellipse cx="47" cy="149" rx="10" ry="7" transform="rotate(-14 47 149)" fill="#DBEAFE" opacity="0.55" />
        <ellipse cx="141" cy="144" rx="10" ry="8.5" transform="rotate(16 141 144)" fill="#FFFFFF" />
        <ellipse cx="141" cy="146" rx="9" ry="6.5" transform="rotate(16 141 146)" fill="#DBEAFE" opacity="0.55" />
      </svg>
    </div>
  );
}

export function DashboardWaveBackdrop() {
  return (
    <div className="pointer-events-none fixed inset-0 z-0 overflow-hidden select-none" aria-hidden="true">
      {/* Subtle top-right ambient soft blue mist */}
      <div
        className="absolute -top-24 right-0 w-[680px] h-[420px] rounded-full opacity-50 blur-3xl"
        style={{
          background: 'radial-gradient(circle, rgba(191,219,254,0.55) 0%, rgba(238,244,254,0) 72%)',
        }}
      />

      {/* Sweeping layered translucent blue-and-white bottom waves matching reference */}
      <svg
        className="absolute bottom-0 left-0 w-full h-[290px] sm:h-[340px]"
        viewBox="0 0 1440 360"
        preserveAspectRatio="none"
        fill="none"
      >
        <defs>
          <linearGradient id="bgWaveLight" x1="0" y1="80" x2="1440" y2="340" gradientUnits="userSpaceOnUse">
            <stop stopColor="#DCEBFF" stopOpacity="0.5" />
            <stop offset="0.5" stopColor="#C7DFFE" stopOpacity="0.65" />
            <stop offset="1" stopColor="#93C5FD" stopOpacity="0.85" />
          </linearGradient>
          <linearGradient id="bgWaveMid" x1="200" y1="140" x2="1440" y2="360" gradientUnits="userSpaceOnUse">
            <stop stopColor="#E6F0FF" stopOpacity="0.8" />
            <stop offset="0.55" stopColor="#BFDBFE" stopOpacity="0.6" />
            <stop offset="1" stopColor="#60A5FA" stopOpacity="0.72" />
          </linearGradient>
          <linearGradient id="bgWaveAccent" x1="640" y1="180" x2="1440" y2="360" gradientUnits="userSpaceOnUse">
            <stop stopColor="#93C5FD" stopOpacity="0.45" />
            <stop offset="0.6" stopColor="#60A5FA" stopOpacity="0.68" />
            <stop offset="1" stopColor="#3B82F6" stopOpacity="0.8" />
          </linearGradient>
        </defs>

        {/* Back gentle wave */}
        <path
          d="M0 245C190 198 350 285 570 280C820 274 1010 150 1245 110C1335 95 1400 100 1440 108V360H0V245Z"
          fill="url(#bgWaveLight)"
        />
        {/* Middle silky translucent wave */}
        <path
          d="M0 295C210 230 390 330 650 302C910 274 1095 182 1315 162C1375 156 1415 160 1440 165V360H0V295Z"
          fill="url(#bgWaveMid)"
        />
        {/* Foreground bright cornflower wave on right */}
        <path
          d="M360 360C575 330 785 280 1015 245C1190 218 1340 216 1440 232V360H360Z"
          fill="url(#bgWaveAccent)"
        />
        {/* Soft white sparkle star on bottom-right wave */}
        <path
          d="M1268 186L1275 206L1295 213L1275 220L1268 240L1261 220L1241 213L1261 206L1268 186Z"
          fill="#FFFFFF"
          opacity="0.42"
        />
      </svg>
    </div>
  );
}

export function PaperPlaneTrailAccent() {
  return (
    <svg
      className="w-28 h-12 shrink-0 pointer-events-none select-none hidden sm:block"
      viewBox="0 0 130 56"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
    >
      {/* Delicate looping dashed flight path */}
      <path
        d="M8 46C18 28 38 22 50 30C62 38 56 49 48 44C40 39 48 24 68 27C80 29 90 26 98 20"
        stroke="#93B4E8"
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeDasharray="4 4"
      />
      {/* Light-blue paper airplane */}
      <g transform="translate(96, 6) rotate(-14)">
        <path
          d="M2 14L28 4L18 25L13 17L2 14Z"
          fill="#DBEAFE"
          stroke="#7AA7E9"
          strokeWidth="1.6"
          strokeLinejoin="round"
        />
        <path d="M28 4L13 17" stroke="#7AA7E9" strokeWidth="1.5" strokeLinecap="round" />
      </g>
    </svg>
  );
}

const WAVE_THEMES = {
  blue: { from: '#DBEAFE', to: '#BFDBFE', soft: '#EFF6FF' },
  green: { from: '#D1FAE5', to: '#A7F3D0', soft: '#ECFDF5' },
  amber: { from: '#FEF3C7', to: '#FDE68A', soft: '#FFFBEB' },
  purple: { from: '#EDE9FE', to: '#DDD6FE', soft: '#F5F3FF' },
};

export function StatCardWave({ tone = 'blue' }) {
  const palette = WAVE_THEMES[tone] || WAVE_THEMES.blue;
  const gradId = `statWave_${tone}`;
  return (
    <svg
      className="pointer-events-none absolute bottom-0 right-0 w-44 h-24 opacity-90"
      viewBox="0 0 200 100"
      preserveAspectRatio="none"
      fill="none"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={gradId} x1="20" y1="80" x2="200" y2="20" gradientUnits="userSpaceOnUse">
          <stop stopColor={palette.soft} stopOpacity="0.1" />
          <stop offset="0.45" stopColor={palette.from} stopOpacity="0.7" />
          <stop offset="1" stopColor={palette.to} stopOpacity="0.95" />
        </linearGradient>
      </defs>
      <path
        d="M10 100C48 92 78 68 122 56C155 47 180 35 200 22V100H10Z"
        fill={`url(#${gradId})`}
      />
      <path
        d="M55 100C92 94 128 82 162 66C178 58 190 52 200 46V100H55Z"
        fill={palette.to}
        opacity="0.45"
      />
    </svg>
  );
}

export function PrimaryActionWave() {
  return (
    <svg
      className="pointer-events-none absolute inset-0 w-full h-full"
      viewBox="0 0 320 120"
      preserveAspectRatio="none"
      fill="none"
      aria-hidden="true"
    >
      <path
        d="M0 95C62 72 115 112 185 88C242 68 278 36 320 42V120H0V95Z"
        fill="#60A5FA"
        opacity="0.22"
      />
      <path
        d="M80 120C140 94 210 106 270 76C292 65 308 58 320 56V120H80Z"
        fill="#93C5FD"
        opacity="0.2"
      />
    </svg>
  );
}

export function LoginHeaderBanner() {
  return (
    <div className="relative bg-gradient-to-br from-[#0E74FF] via-[#0A53E4] to-[#083EC4] pt-6 pb-10 px-5 sm:px-7 text-white overflow-hidden select-none">
      {/* Silky translucent wave ribbons inside blue banner */}
      <svg
        className="pointer-events-none absolute inset-0 w-full h-full"
        viewBox="0 0 560 190"
        preserveAspectRatio="none"
        fill="none"
        aria-hidden="true"
      >
        <defs>
          <linearGradient id="loginBannerWave1" x1="0" y1="0" x2="560" y2="190" gradientUnits="userSpaceOnUse">
            <stop stopColor="#38BDF8" stopOpacity="0.34" />
            <stop offset="0.5" stopColor="#2563EB" stopOpacity="0.12" />
            <stop offset="1" stopColor="#60A5FA" stopOpacity="0.32" />
          </linearGradient>
          <linearGradient id="loginBannerWave2" x1="420" y1="0" x2="560" y2="180" gradientUnits="userSpaceOnUse">
            <stop stopColor="#60A5FA" stopOpacity="0.3" />
            <stop offset="1" stopColor="#1D4ED8" stopOpacity="0.1" />
          </linearGradient>
        </defs>
        <path
          d="M-20 45C75 110 175 135 280 95C375 58 450 -10 580 18V190H-20V45Z"
          fill="url(#loginBannerWave1)"
        />
        <path
          d="M360 0C425 45 455 115 560 140V0H360Z"
          fill="url(#loginBannerWave2)"
        />
      </svg>

      {/* Main Horizontal Brand Lockup: Mascot | EduTest AI + Subtitle */}
      <div className="relative z-10 flex items-center justify-center gap-3.5 sm:gap-5">
        {/* Cute 3D-shaded mascot robot reading open book */}
        <svg
          className="w-[104px] h-[98px] sm:w-[116px] sm:h-[108px] shrink-0 drop-shadow-[0_10px_18px_rgba(3,20,75,0.42)] animate-mascot-float"
          viewBox="0 0 156 144"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          aria-hidden="true"
        >
          <defs>
            <linearGradient id="lHead" x1="40" y1="36" x2="110" y2="96" gradientUnits="userSpaceOnUse">
              <stop stopColor="#FFFFFF" />
              <stop offset="0.68" stopColor="#EFF4FF" />
              <stop offset="1" stopColor="#C3D7FA" />
            </linearGradient>
            <linearGradient id="lVisor" x1="48" y1="48" x2="104" y2="86" gradientUnits="userSpaceOnUse">
              <stop stopColor="#09132B" />
              <stop offset="1" stopColor="#17274D" />
            </linearGradient>
            <linearGradient id="lCap" x1="30" y1="8" x2="112" y2="38" gradientUnits="userSpaceOnUse">
              <stop stopColor="#3B82F6" />
              <stop offset="0.55" stopColor="#1D4ED8" />
              <stop offset="1" stopColor="#172B73" />
            </linearGradient>
            <linearGradient id="lBook" x1="16" y1="98" x2="136" y2="138" gradientUnits="userSpaceOnUse">
              <stop stopColor="#60A5FA" />
              <stop offset="0.5" stopColor="#2563EB" />
              <stop offset="1" stopColor="#1E40AF" />
            </linearGradient>
            <linearGradient id="lPages" x1="22" y1="92" x2="130" y2="128" gradientUnits="userSpaceOnUse">
              <stop stopColor="#FFFFFF" />
              <stop offset="1" stopColor="#DBEAFE" />
            </linearGradient>
            <filter id="lCyanGlow" x="-25%" y="-25%" width="150%" height="150%">
              <feGaussianBlur stdDeviation="1.6" result="blur" />
              <feMerge>
                <feMergeNode in="blur" />
                <feMergeNode in="SourceGraphic" />
              </feMerge>
            </filter>
          </defs>

          {/* Yellow spark strokes top-right */}
          <path d="M115 24L121 11" stroke="#FACC15" strokeWidth="5.2" strokeLinecap="round" />
          <path d="M126 32L138 25" stroke="#FACC15" strokeWidth="5.2" strokeLinecap="round" />

          {/* Open glowing book underneath */}
          <path
            d="M16 112C40 100 62 103 77 115C92 103 114 100 138 112L132 132C110 121 91 124 77 135C63 124 44 121 22 132L16 112Z"
            fill="url(#lBook)"
          />
          <path
            d="M22 106C43 96 63 99 77 110C91 99 111 96 132 106L127 123C108 114 90 117 77 127C64 117 46 114 27 123L22 106Z"
            fill="url(#lPages)"
          />
          <path d="M77 112V132" stroke="#93C5FD" strokeWidth="2.2" />

          {/* Small glowing robot hands resting on book */}
          <ellipse cx="44" cy="107" rx="9" ry="7" fill="#FFFFFF" />
          <ellipse cx="111" cy="103" rx="9.5" ry="7.5" fill="#EFF6FF" />

          {/* Ear pods */}
          <rect x="29" y="61" width="11" height="24" rx="5.5" fill="#38BDF8" />
          <rect x="112" y="61" width="11" height="24" rx="5.5" fill="#38BDF8" />

          {/* Robot head */}
          <rect x="37" y="40" width="78" height="58" rx="26" fill="url(#lHead)" />
          <ellipse cx="66" cy="47" rx="16" ry="4.5" fill="#FFFFFF" opacity="0.92" />

          {/* Dark rounded visor */}
          <rect x="46" y="51" width="60" height="38" rx="16" fill="url(#lVisor)" />
          <g filter="url(#lCyanGlow)">
            <path d="M57 70C57 64 66 64 66 70" stroke="#38BDF8" strokeWidth="4.2" strokeLinecap="round" />
            <path d="M86 70C86 64 95 64 95 70" stroke="#38BDF8" strokeWidth="4.2" strokeLinecap="round" />
            <path d="M71 76.5C74 80.5 78.5 80.5 81.5 76.5" stroke="#38BDF8" strokeWidth="3.4" strokeLinecap="round" />
          </g>

          {/* Tilted graduation cap with gold tassel */}
          <g transform="rotate(-8 75 28)">
            <path d="M49 32V42C49 46.5 101 46.5 101 42V32" fill="#1E40AF" />
            <polygon points="75,9 119,25 75,40 31,25" fill="url(#lCap)" />
            <polygon points="75,12 110,25 75,28 40,25" fill="#60A5FA" opacity="0.3" />
            <ellipse cx="75" cy="24" rx="4" ry="2.2" fill="#FBBF24" />
            <path d="M73 24C52 26 36 30 33 42L31 59" stroke="#FBBF24" strokeWidth="3.4" strokeLinecap="round" />
            <path d="M27.5 59H34.5L36.5 69C33 71 29 71 25.5 69L27.5 59Z" fill="#F59E0B" />
          </g>
        </svg>

        {/* Vertical hairline separator */}
        <div className="w-px h-16 sm:h-[70px] bg-white/45 shrink-0" aria-hidden="true" />

        {/* Right brand wordmark with orbiting golden AI ring + subtitle */}
        <div className="flex flex-col items-start min-w-0">
          <div className="relative inline-flex items-baseline leading-none">
            <span className="text-[31px] sm:text-[38px] font-extrabold tracking-tight text-white">
              EduTest
            </span>
            <span className="relative inline-block ml-1.5 sm:ml-2">
              <span className="relative z-10 text-[31px] sm:text-[38px] font-extrabold tracking-tight text-transparent bg-clip-text bg-gradient-to-b from-[#FDE047] via-[#FBBF24] to-[#F59E0B]">
                AI
              </span>
              {/* Orbiting golden ring with luminous dot looping around AI */}
              <svg
                className="pointer-events-none absolute -left-5 -top-3.5 w-[92px] h-[64px] sm:-left-6 sm:-top-4 sm:w-[106px] sm:h-[74px]"
                viewBox="0 0 116 80"
                fill="none"
                aria-hidden="true"
              >
                <defs>
                  <linearGradient id="aiOrbitGrad" x1="10" y1="68" x2="108" y2="12" gradientUnits="userSpaceOnUse">
                    <stop stopColor="#F59E0B" />
                    <stop offset="0.55" stopColor="#FBBF24" />
                    <stop offset="1" stopColor="#FDE047" />
                  </linearGradient>
                </defs>
                <path
                  d="M14 22C34 5 78 2 98 15C114 25 108 49 82 61C58 72 34 72 22 65"
                  stroke="url(#aiOrbitGrad)"
                  strokeWidth="3.2"
                  strokeLinecap="round"
                />
                <circle cx="14" cy="22" r="2.6" fill="#FDE047" />
                <circle cx="22" cy="65" r="2.6" fill="#FBBF24" />
                <circle cx="98" cy="15" r="2.2" fill="#FEF08A" />
              </svg>
            </span>
          </div>
          <p className="text-[11.5px] sm:text-[13px] font-medium text-blue-50/95 mt-2 tracking-[0.005em] leading-snug">
            Nền tảng Kiểm tra &amp; Đánh giá Trực tuyến Đa môn
          </p>
        </div>
      </div>

      {/* Organic crisp white wave along bottom edge of header */}
      <svg
        className="pointer-events-none absolute bottom-0 left-0 w-full h-7 sm:h-8"
        viewBox="0 0 560 40"
        preserveAspectRatio="none"
        fill="none"
        aria-hidden="true"
      >
        <path
          d="M0 16C95 -2 205 4 315 16C425 28 500 22 560 4V40H0V16Z"
          fill="#FFFFFF"
        />
      </svg>
    </div>
  );
}

export function LoginCardBottomWave() {
  return (
    <div className="pointer-events-none relative w-full h-14 sm:h-16 overflow-hidden select-none -mt-2" aria-hidden="true">
      <svg
        className="w-full h-full block"
        viewBox="0 0 560 72"
        preserveAspectRatio="none"
        fill="none"
      >
        <defs>
          <linearGradient id="loginBotSoft" x1="0" y1="20" x2="560" y2="72" gradientUnits="userSpaceOnUse">
            <stop stopColor="#DBEAFE" stopOpacity="0.7" />
            <stop offset="0.55" stopColor="#BFDBFE" stopOpacity="0.6" />
            <stop offset="1" stopColor="#60A5FA" stopOpacity="0.9" />
          </linearGradient>
          <linearGradient id="loginBotVivid" x1="220" y1="35" x2="560" y2="72" gradientUnits="userSpaceOnUse">
            <stop stopColor="#93C5FD" stopOpacity="0.55" />
            <stop offset="0.6" stopColor="#3B82F6" stopOpacity="0.82" />
            <stop offset="1" stopColor="#1D7AFC" stopOpacity="0.95" />
          </linearGradient>
        </defs>
        <path
          d="M0 24C90 10 190 48 310 42C415 36 490 8 560 12V72H0V24Z"
          fill="url(#loginBotSoft)"
        />
        <path
          d="M0 52C115 36 225 62 355 48C450 38 515 24 560 20V72H0V52Z"
          fill="url(#loginBotVivid)"
        />
      </svg>
    </div>
  );
}

