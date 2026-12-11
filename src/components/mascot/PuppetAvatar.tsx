import React, { useEffect, useState } from 'react';
import type {
  MascotAccessoryId,
  MascotExpression,
  MascotType,
  MascotVariant,
} from '../../lib/mascot';
import { MascotAccessoryLayer } from './MascotAccessoryLayer';

type TailStyle = 'striped' | 'fluffy' | 'curly' | 'tufted' | 'round' | 'dragon' | 'none';

interface SpeciesPuppetStyle {
  fur: string;
  paw: string;
  tailStyle: TailStyle;
  tailColor: string;
  tailAccent?: string;
  /** Male office suit palette */
  maleVest: string;
  maleShirt: string;
  maleTie: string;
  malePants: string;
  maleShoes: string;
  /** Female chic office-lady palette */
  femaleBlazer: string;
  femaleSkirt: string;
  femaleHeels: string;
  handbagColor: string;
}

const OUTLINE = '#4A2C1D';

/** Dedicated feminine head sprites (with baked eyelashes & pearl earrings) */
const DEDICATED_FEMININE_HEADS: ReadonlySet<string> = new Set([
  'tiger',
  'capybara',
  'buffalo',
  'cat',
]);

/** Species-tailored fur, tails, and office outfit palettes shared across the modular puppet rig */
const SPECIES_PUPPET_STYLES: Record<MascotType, SpeciesPuppetStyle> = {
  tiger: {
    fur: '#F8BA63',
    paw: '#F5A642',
    tailStyle: 'striped',
    tailColor: '#F8BA63',
    tailAccent: '#5D3520',
    maleVest: '#3B4D6B',
    maleShirt: '#FFFFFF',
    maleTie: '#1E3A5F',
    malePants: '#28364D',
    maleShoes: '#232833',
    femaleBlazer: '#E8D5C0',
    femaleSkirt: '#6E859E',
    femaleHeels: '#E9D5C3',
    handbagColor: '#C58B5B',
  },
  capybara: {
    fur: '#D1935E',
    paw: '#6D4B3B',
    tailStyle: 'none',
    tailColor: '#D1935E',
    maleVest: '#C8A87E',
    maleShirt: '#FFFFFF',
    maleTie: '#9C7348',
    malePants: '#5D4436',
    maleShoes: '#4B3224',
    femaleBlazer: '#D3AE83',
    femaleSkirt: '#F8F2E4',
    femaleHeels: '#B88961',
    handbagColor: '#8B5E3C',
  },
  buffalo: {
    fur: '#6F635D',
    paw: '#3D3532',
    tailStyle: 'tufted',
    tailColor: '#6F635D',
    tailAccent: '#3D3532',
    maleVest: '#2D3C59',
    maleShirt: '#FFFFFF',
    maleTie: '#881D3A',
    malePants: '#222E44',
    maleShoes: '#1F232B',
    femaleBlazer: '#2D3C59',
    femaleSkirt: '#24314A',
    femaleHeels: '#6B1C30',
    handbagColor: '#7C2339',
  },
  cat: {
    fur: '#F7AD5C',
    paw: '#FFF7EC',
    tailStyle: 'striped',
    tailColor: '#F7AD5C',
    tailAccent: '#D97B30',
    maleVest: '#9CA3AF',
    maleShirt: '#DFF2FE',
    maleTie: '#2B4C7E',
    malePants: '#4B5563',
    maleShoes: '#27272A',
    femaleBlazer: '#FAF3E7',
    femaleSkirt: '#2A3950',
    femaleHeels: '#222B3B',
    handbagColor: '#D97B48',
  },
  rat: {
    fur: '#CFC9C4',
    paw: '#F3B7BD',
    tailStyle: 'curly',
    tailColor: '#F3B7BD',
    maleVest: '#4B5563',
    maleShirt: '#E0F2FE',
    maleTie: '#2563EB',
    malePants: '#374151',
    maleShoes: '#1F2937',
    femaleBlazer: '#F9DDE3',
    femaleSkirt: '#4B5563',
    femaleHeels: '#374151',
    handbagColor: '#E58FA5',
  },
  dragon: {
    fur: '#9AD9B5',
    paw: '#7CC79D',
    tailStyle: 'dragon',
    tailColor: '#9AD9B5',
    tailAccent: '#F5C451',
    maleVest: '#272936',
    maleShirt: '#FFFFFF',
    maleTie: '#D99B26',
    malePants: '#1F212B',
    maleShoes: '#18181B',
    femaleBlazer: '#1F5C5B',
    femaleSkirt: '#174544',
    femaleHeels: '#D4A036',
    handbagColor: '#D4A036',
  },
  snake: {
    fur: '#94E2C1',
    paw: '#74CEA9',
    tailStyle: 'curly',
    tailColor: '#74CEA9',
    maleVest: '#2E5945',
    maleShirt: '#1F2937',
    maleTie: '#4ADE80',
    malePants: '#1F2937',
    maleShoes: '#18181B',
    femaleBlazer: '#1F6E58',
    femaleSkirt: '#164E3E',
    femaleHeels: '#27272A',
    handbagColor: '#2E5945',
  },
  horse: {
    fur: '#D6A274',
    paw: '#6B442A',
    tailStyle: 'fluffy',
    tailColor: '#6B442A',
    maleVest: '#7C5336',
    maleShirt: '#FFFFFF',
    maleTie: '#1E3A5F',
    malePants: '#E5D5C0',
    maleShoes: '#5C3A21',
    femaleBlazer: '#B88961',
    femaleSkirt: '#5C3A21',
    femaleHeels: '#5C3A21',
    handbagColor: '#7C5336',
  },
  goat: {
    fur: '#FAF3E6',
    paw: '#8C7A6B',
    tailStyle: 'round',
    tailColor: '#FAF3E6',
    maleVest: '#E6D9C3',
    maleShirt: '#DCFCE7',
    maleTie: '#15803D',
    malePants: '#64748B',
    maleShoes: '#78553A',
    femaleBlazer: '#C7E8CA',
    femaleSkirt: '#F5EFE2',
    femaleHeels: '#C29B70',
    handbagColor: '#A3C9A8',
  },
  monkey: {
    fur: '#D89A58',
    paw: '#F4D4A8',
    tailStyle: 'curly',
    tailColor: '#D89A58',
    maleVest: '#8B5A2B',
    maleShirt: '#FFFFFF',
    maleTie: '#B91C1C',
    malePants: '#4A3525',
    maleShoes: '#3B2618',
    femaleBlazer: '#C86446',
    femaleSkirt: '#2B2D38',
    femaleHeels: '#2B2D38',
    handbagColor: '#C86446',
  },
  rooster: {
    fur: '#FFF3C4',
    paw: '#F59E0B',
    tailStyle: 'fluffy',
    tailColor: '#DC2626',
    maleVest: '#94A3B8',
    maleShirt: '#FFFFFF',
    maleTie: '#DC2626',
    malePants: '#334155',
    maleShoes: '#1E293B',
    femaleBlazer: '#FAF3E3',
    femaleSkirt: '#9F1239',
    femaleHeels: '#D8B49A',
    handbagColor: '#9F1239',
  },
  dog: {
    fur: '#E9BE82',
    paw: '#FFF7E8',
    tailStyle: 'fluffy',
    tailColor: '#B87A45',
    maleVest: '#3B6EA5',
    maleShirt: '#FFFFFF',
    maleTie: '#1D4ED8',
    malePants: '#B89E7C',
    maleShoes: '#6B442A',
    femaleBlazer: '#F7EFE3',
    femaleSkirt: '#C59B6D',
    femaleHeels: '#B88961',
    handbagColor: '#8B5A2B',
  },
  pig: {
    fur: '#FBC7CF',
    paw: '#B57B84',
    tailStyle: 'curly',
    tailColor: '#F497A9',
    maleVest: '#2D3E5E',
    maleShirt: '#FCE7F3',
    maleTie: '#DB2777',
    malePants: '#23314A',
    maleShoes: '#5C3A21',
    femaleBlazer: '#FFF5F7',
    femaleSkirt: '#C26D83',
    femaleHeels: '#E8C5B8',
    handbagColor: '#D97B93',
  },
  panda: {
    fur: '#FFFFFF',
    paw: '#2D2D34',
    tailStyle: 'round',
    tailColor: '#2D2D34',
    maleVest: '#27272A',
    maleShirt: '#FFFFFF',
    maleTie: '#16A34A',
    malePants: '#18181B',
    maleShoes: '#18181B',
    femaleBlazer: '#F4F4F5',
    femaleSkirt: '#27272A',
    femaleHeels: '#18181B',
    handbagColor: '#27272A',
  },
  fox: {
    fur: '#F48C42',
    paw: '#3E2723',
    tailStyle: 'fluffy',
    tailColor: '#F48C42',
    tailAccent: '#FFF8F0',
    maleVest: '#52525B',
    maleShirt: '#27272A',
    maleTie: '#F97316',
    malePants: '#27272A',
    maleShoes: '#18181B',
    femaleBlazer: '#27272A',
    femaleSkirt: '#18181B',
    femaleHeels: '#B91C1C',
    handbagColor: '#B91C1C',
  },
  rabbit: {
    fur: '#FFF8F0',
    paw: '#FBCFE8',
    tailStyle: 'round',
    tailColor: '#FFFFFF',
    maleVest: '#93C5FD',
    maleShirt: '#FFFFFF',
    maleTie: '#1D4ED8',
    malePants: '#64748B',
    maleShoes: '#78553A',
    femaleBlazer: '#FFFFFF',
    femaleSkirt: '#F9A8D4',
    femaleHeels: '#F5E6DC',
    handbagColor: '#F472B6',
  },
  penguin: {
    fur: '#7C93B0',
    paw: '#F59E0B',
    tailStyle: 'round',
    tailColor: '#475569',
    maleVest: '#1E293B',
    maleShirt: '#FFFFFF',
    maleTie: '#38BDF8',
    malePants: '#0F172A',
    maleShoes: '#1E293B',
    femaleBlazer: '#1E3A5F',
    femaleSkirt: '#F8FAFC',
    femaleHeels: '#1E3A5F',
    handbagColor: '#38BDF8',
  },
  frog: {
    fur: '#86D693',
    paw: '#65C275',
    tailStyle: 'none',
    tailColor: '#86D693',
    maleVest: '#D9C7A3',
    maleShirt: '#FFFFFF',
    maleTie: '#15803D',
    malePants: '#5C4B3B',
    maleShoes: '#4A3828',
    femaleBlazer: '#F7F4E9',
    femaleSkirt: '#5A8F69',
    femaleHeels: '#D8C3A5',
    handbagColor: '#5A8F69',
  },
};

interface PuppetAvatarProps {
  mascotType: MascotType;
  expression?: MascotExpression;
  accessory?: MascotAccessoryId;
  variant?: MascotVariant;
  size?: number;
  className?: string;
  withBadgeBg?: boolean;
  isPetting?: boolean;
}

function renderTail(style: SpeciesPuppetStyle, tailAnimClass: string): React.ReactNode {
  if (style.tailStyle === 'none') return null;

  return (
    <g
      className={tailAnimClass}
      style={{ transformOrigin: '78px 92px' }}
    >
      {style.tailStyle === 'striped' && (
        <>
          <path
            d="M76 94 C94 96, 108 86, 107 72 C106 65, 97 65, 97 73 C97 82, 88 86, 76 86 Z"
            fill={style.tailColor}
            stroke={OUTLINE}
            strokeWidth="3.2"
            strokeLinejoin="round"
          />
          <path
            d="M89 85 L92 93 M98 78 L105 82 M98 70 L106 72"
            stroke={style.tailAccent || OUTLINE}
            strokeWidth="3"
            strokeLinecap="round"
          />
        </>
      )}
      {style.tailStyle === 'fluffy' && (
        <>
          <path
            d="M76 93 C94 97, 111 85, 109 68 C108 60, 96 61, 93 70 C90 79, 84 84, 76 85 Z"
            fill={style.tailColor}
            stroke={OUTLINE}
            strokeWidth="3.2"
            strokeLinejoin="round"
          />
          {style.tailAccent && (
            <path
              d="M98 63 C105 62, 110 66, 108 73 C103 74, 98 70, 98 63 Z"
              fill={style.tailAccent}
            />
          )}
        </>
      )}
      {style.tailStyle === 'curly' && (
        <path
          d="M77 91 C92 93, 104 86, 103 77 C102 70, 93 70, 93 76 C93 81, 100 81, 101 76"
          fill="none"
          stroke={OUTLINE}
          strokeWidth="6.5"
          strokeLinecap="round"
        />
      )}
      {style.tailStyle === 'curly' && (
        <path
          d="M77 91 C92 93, 104 86, 103 77 C102 70, 93 70, 93 76 C93 81, 100 81, 101 76"
          fill="none"
          stroke={style.tailColor}
          strokeWidth="3.2"
          strokeLinecap="round"
        />
      )}
      {style.tailStyle === 'tufted' && (
        <>
          <path
            d="M76 92 C90 95, 99 90, 102 82"
            fill="none"
            stroke={OUTLINE}
            strokeWidth="5"
            strokeLinecap="round"
          />
          <path
            d="M76 92 C90 95, 99 90, 102 82"
            fill="none"
            stroke={style.tailColor}
            strokeWidth="2.4"
            strokeLinecap="round"
          />
          <path
            d="M100 82 C104 74, 112 73, 111 81 C110 86, 104 88, 100 82 Z"
            fill={style.tailAccent || OUTLINE}
            stroke={OUTLINE}
            strokeWidth="2.6"
            strokeLinejoin="round"
          />
        </>
      )}
      {style.tailStyle === 'dragon' && (
        <>
          <path
            d="M76 94 C94 97, 109 87, 108 72 C107 66, 98 67, 98 74 C98 83, 88 86, 76 86 Z"
            fill={style.tailColor}
            stroke={OUTLINE}
            strokeWidth="3.2"
            strokeLinejoin="round"
          />
          <path
            d="M101 66 L109 61 L107 71 Z"
            fill={style.tailAccent || '#F5C451'}
            stroke={OUTLINE}
            strokeWidth="2.2"
            strokeLinejoin="round"
          />
        </>
      )}
      {style.tailStyle === 'round' && (
        <circle
          cx="88"
          cy="90"
          r="9"
          fill={style.tailColor}
          stroke={OUTLINE}
          strokeWidth="3.2"
        />
      )}
    </g>
  );
}

export const PuppetAvatar: React.FC<PuppetAvatarProps> = ({
  mascotType,
  expression = 'happy',
  accessory = 'none',
  variant = 'default',
  size = 76,
  className = '',
  withBadgeBg = false,
  isPetting = false,
}) => {
  const isFeminine = variant === 'feminine';
  const isCelebrating = expression === 'celebrating' || isPetting;
  const isSleeping = expression === 'sleeping' && !isPetting;
  const isAlert = expression === 'alert' && !isPetting;
  const isChill = expression === 'chill' && !isPetting;
  const isWorking = expression === 'working' && !isPetting;
  const isCoffee = expression === 'coffee' && !isPetting;

  const hasEyeAccessory = accessory === 'sunglasses' || accessory === 'nerd_glasses';
  const [blink, setBlink] = useState(false);
  const [isHovered, setIsHovered] = useState(false);
  const [idleWave, setIdleWave] = useState(false);

  // Natural eye blink every 2.6 - 5.2s
  useEffect(() => {
    if (hasEyeAccessory || isSleeping || isCelebrating || isChill) return undefined;
    let timer: number;
    let reopen: number;
    const schedule = () => {
      timer = window.setTimeout(() => {
        setBlink(true);
        reopen = window.setTimeout(() => {
          setBlink(false);
          schedule();
        }, 160);
      }, 2600 + Math.random() * 2600);
    };
    schedule();
    return () => {
      window.clearTimeout(timer);
      window.clearTimeout(reopen);
      setBlink(false);
    };
  }, [hasEyeAccessory, isSleeping, isCelebrating, isChill]);

  // Periodic friendly idle wave every 7 - 12s (keeps character feeling alive & smart!)
  useEffect(() => {
    if (isSleeping || isAlert || isWorking) return undefined;
    let timer: number;
    let reset: number;
    const scheduleWave = () => {
      timer = window.setTimeout(() => {
        setIdleWave(true);
        reset = window.setTimeout(() => {
          setIdleWave(false);
          scheduleWave();
        }, 1250);
      }, 6500 + Math.random() * 5500);
    };
    scheduleWave();
    return () => {
      window.clearTimeout(timer);
      window.clearTimeout(reset);
      setIdleWave(false);
    };
  }, [isSleeping, isAlert, isWorking]);

  const eyesClosed = !hasEyeAccessory && (isSleeping || isCelebrating || isChill || blink);
  const isWaving = isHovered || isCelebrating || idleWave;
  const base = import.meta.env.BASE_URL || '/';
  const hasDedicatedHead = isFeminine && DEDICATED_FEMININE_HEADS.has(mascotType);
  const headKey = hasDedicatedHead ? `${mascotType}_feminine` : mascotType;
  const style = SPECIES_PUPPET_STYLES[mascotType] || SPECIES_PUPPET_STYLES.capybara;

  // Joint animation classes
  const rootAnim = isCelebrating ? 'puppet-jump' : '';
  const headAnim = isSleeping
    ? 'puppet-head-sleep'
    : isAlert
    ? 'puppet-head-alert'
    : isWorking
    ? 'puppet-head-work'
    : isCelebrating || isHovered
    ? 'puppet-head-happy'
    : 'puppet-head-idle';
  const tailAnim = isCelebrating || isHovered ? 'puppet-tail-excited' : isSleeping ? '' : 'puppet-tail-wag';
  const armRAnim = isWaving
    ? 'puppet-arm-r-wave'
    : isWorking
    ? 'puppet-arm-r-work'
    : isSleeping
    ? ''
    : 'puppet-arm-r-idle';
  const armLAnim = isCelebrating
    ? 'puppet-arm-l-cheer'
    : isWorking
    ? 'puppet-arm-l-work'
    : isSleeping
    ? ''
    : 'puppet-arm-l-idle';

  const lightLock: React.CSSProperties = {
    colorScheme: 'only light',
    forcedColorAdjust: 'none',
    filter: 'none',
  };

  return (
    <div
      onMouseEnter={() => setIsHovered(true)}
      onMouseLeave={() => setIsHovered(false)}
      className={`relative inline-flex items-center justify-center select-none ${rootAnim} ${className}`}
      style={{
        width: size,
        height: size,
        ...lightLock,
        ...(withBadgeBg
          ? { background: '#FFFFFF', borderRadius: '9999px', border: '3px solid #FDE68A' }
          : null),
      }}
    >
      {/* LAYER 1-4: Articulated 60 FPS Modular Office Body (Tail + Legs + Torso + Arms + Props) */}
      <svg
        viewBox="0 0 120 120"
        className="absolute inset-0 w-full h-full overflow-visible pointer-events-none"
        style={lightLock}
        aria-hidden="true"
      >
        {/* 1. Wagging Tail (behind body) */}
        {renderTail(style, tailAnim)}

        {/* 2. Grounded Legs & Glossy Office Footwear */}
        {isFeminine ? (
          <g>
            {/* Left slender chibi leg + pointed kitten-heel pump */}
            <path
              d="M44 96 L43 108 L53 108 L54 96 Z"
              fill={style.fur}
              stroke={OUTLINE}
              strokeWidth="3"
              strokeLinejoin="round"
            />
            <path
              d="M41 106 C41 104, 54 104, 54 108 L54 114 C50 116, 42 116, 39 113 C38 111, 39 107, 41 106 Z"
              fill={style.femaleHeels}
              stroke={OUTLINE}
              strokeWidth="3"
              strokeLinejoin="round"
            />
            <ellipse cx="44" cy="110" rx="2.5" ry="1.2" fill="#FFFFFF" fillOpacity="0.45" />

            {/* Right slender chibi leg + pointed kitten-heel pump */}
            <path
              d="M66 96 L67 108 L77 108 L76 96 Z"
              fill={style.fur}
              stroke={OUTLINE}
              strokeWidth="3"
              strokeLinejoin="round"
            />
            <path
              d="M66 108 C66 104, 79 104, 79 106 C81 107, 82 111, 81 113 C78 116, 70 116, 66 114 Z"
              fill={style.femaleHeels}
              stroke={OUTLINE}
              strokeWidth="3"
              strokeLinejoin="round"
            />
            <ellipse cx="76" cy="110" rx="2.5" ry="1.2" fill="#FFFFFF" fillOpacity="0.45" />
          </g>
        ) : (
          <g>
            {/* Male tailored office trousers */}
            <path
              d="M38 89 H82 L80 109 H64 L60 100 L56 109 H40 Z"
              fill={style.malePants}
              stroke={OUTLINE}
              strokeWidth="3.2"
              strokeLinejoin="round"
            />
            {/* Glossy leather oxford dress shoes */}
            <rect
              x="37"
              y="107"
              width="20"
              height="8.5"
              rx="4.2"
              fill={style.maleShoes}
              stroke={OUTLINE}
              strokeWidth="3"
            />
            <rect
              x="63"
              y="107"
              width="20"
              height="8.5"
              rx="4.2"
              fill={style.maleShoes}
              stroke={OUTLINE}
              strokeWidth="3"
            />
            <ellipse cx="43" cy="110.5" rx="3" ry="1.1" fill="#FFFFFF" fillOpacity="0.45" />
            <ellipse cx="69" cy="110.5" rx="3" ry="1.1" fill="#FFFFFF" fillOpacity="0.45" />
          </g>
        )}

        {/* 3. Breathing Office Torso & Outfit */}
        <g className="puppet-torso-breathe" style={{ transformOrigin: '60px 92px' }}>
          {isFeminine ? (
            <>
              {/* High-waisted fitted mini pencil skirt */}
              <path
                d="M40 82 H80 L83 98 C72 101, 48 101, 37 98 Z"
                fill={style.femaleSkirt}
                stroke={OUTLINE}
                strokeWidth="3.2"
                strokeLinejoin="round"
              />
              {/* Chic side slit detail */}
              <path d="M74 99 L75 93 L78 99" fill={style.fur} stroke={OUTLINE} strokeWidth="2" strokeLinejoin="round" />

              {/* Ivory V-neck silk office blouse */}
              <path
                d="M42 64 H78 L79 83 H41 Z"
                fill="#FFFDF9"
                stroke={OUTLINE}
                strokeWidth="3"
                strokeLinejoin="round"
              />
              {/* V-neck cutout + dainty gold pearl necklace */}
              <path d="M52 64 L60 74 L68 64" fill={style.fur} fillOpacity="0.35" stroke={OUTLINE} strokeWidth="2.2" strokeLinejoin="round" />
              <path d="M54 65 Q60 72 66 65" fill="none" stroke="#D99B26" strokeWidth="1.6" />
              <circle cx="60" cy="70.5" r="2" fill="#FFFDF9" stroke="#D99B26" strokeWidth="1.2" />

              {/* Stylish cropped open-front office blazer */}
              <path
                d="M38 64 L52 64 L56 83 L39 83 Z"
                fill={style.femaleBlazer}
                stroke={OUTLINE}
                strokeWidth="3"
                strokeLinejoin="round"
              />
              <path
                d="M82 64 L68 64 L64 83 L81 83 Z"
                fill={style.femaleBlazer}
                stroke={OUTLINE}
                strokeWidth="3"
                strokeLinejoin="round"
              />
              {/* Slim waist belt + gleaming gold buckle */}
              <rect x="40" y="80" width="40" height="4.5" rx="2" fill="#3E2723" />
              <rect x="56" y="79" width="8" height="6.5" rx="1.6" fill="#FACC15" stroke={OUTLINE} strokeWidth="1.8" />
            </>
          ) : (
            <>
              {/* Crisp dress shirt base */}
              <path
                d="M38 64 H82 L82 91 H38 Z"
                fill={style.maleShirt}
                stroke={OUTLINE}
                strokeWidth="3.2"
                strokeLinejoin="round"
              />
              {/* Neat necktie */}
              <path
                d="M56 66 H64 L62 72 L65 86 L60 90 L55 86 L58 72 Z"
                fill={style.maleTie}
                stroke={OUTLINE}
                strokeWidth="2.2"
                strokeLinejoin="round"
              />
              {/* Tailored 2-button office vest */}
              <path
                d="M39 64 H51 L60 77 L69 64 H81 L82 90 L60 92 L38 90 Z"
                fill={style.maleVest}
                stroke={OUTLINE}
                strokeWidth="3.2"
                strokeLinejoin="round"
              />
              {/* Shirt collar points */}
              <path d="M49 64 L57 71 L60 65 L63 71 L71 64" fill={style.maleShirt} stroke={OUTLINE} strokeWidth="2.2" strokeLinejoin="round" />
              {/* Vest buttons & belt buckle */}
              <circle cx="60" cy="80.5" r="1.7" fill={OUTLINE} />
              <circle cx="60" cy="86" r="1.7" fill={OUTLINE} />
              <rect x="56.5" y="90" width="7" height="4" rx="1.2" fill="#E2E8F0" stroke={OUTLINE} strokeWidth="1.6" />
            </>
          )}
        </g>

        {/* 4A. Articulated Left Arm (shoulder pivot at 40, 70) + Optional Chic Designer Handbag */}
        <g className={armLAnim} style={{ transformOrigin: '40px 70px' }}>
          <path
            d="M40 66 C31 69, 27 78, 28 85 C29 89, 36 89, 38 84 L42 75 Z"
            fill={isFeminine ? style.femaleBlazer : style.maleShirt}
            stroke={OUTLINE}
            strokeWidth="3"
            strokeLinejoin="round"
          />
          <circle cx="32.5" cy="86.5" r="5" fill={style.paw} stroke={OUTLINE} strokeWidth="2.8" />
          {/* Chic designer handbag hooked on left arm for feminine variant */}
          {isFeminine && !isWorking && (
            <g transform="translate(17, 84)">
              <path d="M6 5 C6 -1, 16 -1, 16 5" fill="none" stroke={OUTLINE} strokeWidth="2.4" strokeLinecap="round" />
              <rect x="2" y="5" width="18" height="14" rx="3.5" fill={style.handbagColor} stroke={OUTLINE} strokeWidth="2.6" />
              <path d="M2 10 L11 13 L20 10" fill="none" stroke={OUTLINE} strokeWidth="2" />
              <rect x="9" y="10.5" width="4" height="3.5" rx="0.8" fill="#FACC15" stroke={OUTLINE} strokeWidth="1.2" />
            </g>
          )}
          {/* Mini accounting notebook during working state */}
          {isWorking && (
            <g transform="translate(18, 80) rotate(-10)">
              <rect x="0" y="0" width="15" height="18" rx="2.5" fill="#FEF3C7" stroke={OUTLINE} strokeWidth="2.4" />
              <line x1="3.5" y1="5.5" x2="11.5" y2="5.5" stroke="#92400E" strokeWidth="1.6" strokeLinecap="round" />
              <line x1="3.5" y1="9.5" x2="11.5" y2="9.5" stroke="#92400E" strokeWidth="1.6" strokeLinecap="round" />
              <line x1="3.5" y1="13.5" x2="9" y2="13.5" stroke="#92400E" strokeWidth="1.6" strokeLinecap="round" />
            </g>
          )}
        </g>

        {/* 4B. Articulated Right Arm (shoulder pivot at 80, 70 — waves hello at 60 FPS!) */}
        <g className={armRAnim} style={{ transformOrigin: '80px 70px' }}>
          <path
            d="M80 66 C89 69, 93 78, 92 85 C91 89, 84 89, 82 84 L78 75 Z"
            fill={isFeminine ? style.femaleBlazer : style.maleShirt}
            stroke={OUTLINE}
            strokeWidth="3"
            strokeLinejoin="round"
          />
          <circle cx="87.5" cy="86.5" r="5" fill={style.paw} stroke={OUTLINE} strokeWidth="2.8" />
        </g>
      </svg>

      {/* LAYER 5: Articulated 60 FPS Head Group (Head WebP + Accessories locked INSIDE head!) */}
      <div
        className={`absolute pointer-events-none ${headAnim}`}
        style={{
          left: '13%',
          top: '0%',
          width: '74%',
          height: '64%',
          transformOrigin: '50% 88%',
          ...lightLock,
        }}
        data-darkreader-ignore=""
      >
        <img
          src={`${base}mascot/puppet/heads/${headKey}_open.webp`}
          alt={`Linh vật ${mascotType}`}
          decoding="async"
          draggable={false}
          data-darkreader-ignore=""
          className="absolute inset-0 w-full h-full object-contain block pointer-events-none"
          style={{ ...lightLock, opacity: eyesClosed ? 0 : 1 }}
        />
        <img
          src={`${base}mascot/puppet/heads/${headKey}_closed.webp`}
          alt=""
          aria-hidden="true"
          decoding="async"
          draggable={false}
          data-darkreader-ignore=""
          className="absolute inset-0 w-full h-full object-contain block pointer-events-none"
          style={{ ...lightLock, opacity: eyesClosed ? 1 : 0 }}
        />

        {/* Head-locked accessories (hats, crowns, glasses tilt in 100% sync with the head!) */}
        {accessory !== 'boba_tea' && (
          <MascotAccessoryLayer
            mascotType="puppet_head"
            accessory={accessory}
            variant={variant}
            hasDedicatedVariantSprite={hasDedicatedHead}
          />
        )}
      </div>

      {/* Side accessory (boba tea) stays anchored to body side */}
      {accessory === 'boba_tea' && (
        <MascotAccessoryLayer
          mascotType={mascotType}
          accessory={accessory}
          variant={variant}
          hasDedicatedVariantSprite={true}
        />
      )}

      {/* Expressive Floating Status Badges */}
      {isSleeping && (
        <span
          className="absolute top-1 right-1 text-xs font-extrabold text-indigo-600 animate-capy-zzz pointer-events-none"
          aria-hidden="true"
        >
          Zzz
        </span>
      )}
      {isAlert && (
        <span
          className="absolute top-0 right-1 flex h-5 w-5 items-center justify-center rounded-full bg-red-500 text-[11px] font-bold text-white pointer-events-none"
          aria-hidden="true"
        >
          !
        </span>
      )}
      {isWorking && (
        <span
          className="absolute -top-1 right-1 text-xs animate-capy-float pointer-events-none"
          aria-hidden="true"
        >
          ⚡
        </span>
      )}
      {isCoffee && (
        <span
          className="absolute -top-1 right-1 text-xs animate-capy-steam pointer-events-none"
          aria-hidden="true"
        >
          ☕
        </span>
      )}
      {isChill && (
        <span
          className="absolute -top-1 left-1 text-xs animate-capy-steam pointer-events-none"
          aria-hidden="true"
        >
          🎵
        </span>
      )}
      {isPetting && (
        <>
          <span
            className="absolute -top-2 left-2 text-sm animate-capy-heart pointer-events-none"
            aria-hidden="true"
          >
            🧡
          </span>
          <span
            className="absolute -top-1 right-3 text-xs animate-capy-heart pointer-events-none"
            style={{ animationDelay: '0.35s' }}
            aria-hidden="true"
          >
            ✨
          </span>
        </>
      )}
    </div>
  );
};
