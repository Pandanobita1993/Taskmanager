import React, { useEffect, useState } from 'react';
import type { MascotType, MascotVariant } from '../../lib/mascot';
import { RigbyAvatar } from './RigbyAvatar';

interface EggAvatarProps {
  streakDays?: number;
  targetDays?: number;
  size?: number;
  className?: string;
  isHatching?: boolean;
  hatchedMascotType?: MascotType;
  hatchedVariant?: MascotVariant;
  onHatchComplete?: () => void;
}

type HatchPhase = 'idle' | 'rattling' | 'popping' | 'revealed';

const CONFETTI_PARTICLES = [
  { tx: '-34px', ty: '-36px', color: '#FACC15', delay: '0s', char: '★' },
  { tx: '34px', ty: '-38px', color: '#F472B6', delay: '0.04s', char: '✦' },
  { tx: '-24px', ty: '-48px', color: '#38BDF8', delay: '0.08s', char: '✧' },
  { tx: '24px', ty: '-46px', color: '#4ADE80', delay: '0.06s', char: '★' },
  { tx: '-40px', ty: '-14px', color: '#FB923C', delay: '0.10s', char: '✦' },
  { tx: '40px', ty: '-16px', color: '#A78BFA', delay: '0.09s', char: '✧' },
];

const SHELL_SHARDS = [
  { tx: '-28px', ty: '-26px', rot: '-75deg', delay: '0.02s' },
  { tx: '26px', ty: '-30px', rot: '82deg', delay: '0.04s' },
  { tx: '-16px', ty: '-38px', rot: '-110deg', delay: '0.06s' },
  { tx: '18px', ty: '-24px', rot: '95deg', delay: '0.05s' },
];

/**
 * Phiên bản Ấp Trứng (5 ngày điểm danh đúng/sớm giờ liên tục):
 * - Giai đoạn 0–1: Trứng rung lắc nhẹ sống động trong ổ rơm.
 * - Giai đoạn 2–3: Nứt vỏ tăng dần + lắc mạnh hơn, ánh sáng vàng hé mở từ vết nứt.
 * - Giai đoạn 4: Rung bần bật sắp nở với quầng sáng rực.
 * - isHatching = true: Chạy chuỗi Rung mạnh -> Bung nắp vỏ + vỡ vụn + pháo hoa -> Linh vật nhảy vọt ra ăn mừng!
 */
export const EggAvatar: React.FC<EggAvatarProps> = ({
  streakDays = 0,
  targetDays = 5,
  size = 88,
  className = '',
  isHatching = false,
  hatchedMascotType = 'capybara',
  hatchedVariant = 'default',
  onHatchComplete,
}) => {
  const progress = Math.max(0, Math.min(streakDays, targetDays));
  const [hatchPhase, setHatchPhase] = useState<HatchPhase>('idle');
  const base = import.meta.env.BASE_URL || '/';

  useEffect(() => {
    if (!isHatching) {
      setHatchPhase('idle');
      return undefined;
    }

    setHatchPhase('rattling');
    const t1 = window.setTimeout(() => setHatchPhase('popping'), 850);
    const t2 = window.setTimeout(() => {
      setHatchPhase('revealed');
      onHatchComplete?.();
    }, 1500);

    return () => {
      window.clearTimeout(t1);
      window.clearTimeout(t2);
    };
  }, [isHatching, onHatchComplete]);

  const effectiveStage = hatchPhase === 'rattling' ? Math.max(4, progress) : progress;

  const eggAnimClass =
    hatchPhase === 'rattling' || effectiveStage >= 4
      ? 'animate-egg-rattle'
      : effectiveStage >= 2
      ? 'animate-egg-wobble-crack'
      : 'animate-egg-wobble-gentle';

  const showWholeEgg = hatchPhase === 'idle' || hatchPhase === 'rattling';
  const showSplitShell = hatchPhase === 'popping' || hatchPhase === 'revealed';

  const lightLock: React.CSSProperties = {
    colorScheme: 'only light',
    forcedColorAdjust: 'none',
    filter: 'none',
  };

  return (
    <div
      className={`relative inline-flex items-center justify-center select-none ${className}`}
      style={{ width: size, height: size, ...lightLock }}
      data-darkreader-ignore=""
      aria-label={
        showSplitShell
          ? `Trứng đã nở ra linh vật ${hatchedMascotType}`
          : `Trứng bí ẩn đang ấp (${progress}/${targetDays})`
      }
    >
      {/* Warm Radial Aura (intensifies as egg gets closer to hatching) */}
      {(effectiveStage >= 1 || hatchPhase !== 'idle') && (
        <div
          className={`absolute inset-1 rounded-full pointer-events-none ${
            effectiveStage >= 3 || hatchPhase === 'rattling' ? 'animate-egg-glow' : ''
          }`}
          style={{
            background: `radial-gradient(circle, rgba(253, 224, 71, ${
              hatchPhase === 'popping' ? 0.85 : Math.min(0.65, 0.16 + effectiveStage * 0.12)
            }) 0%, rgba(253, 224, 71, 0) 72%)`,
            zIndex: 0,
          }}
        />
      )}

      {/* Golden Hatch Light Flash */}
      {hatchPhase === 'popping' && (
        <div
          className="absolute inset-0 rounded-full pointer-events-none animate-egg-flash"
          style={{
            background: 'radial-gradient(circle, #FFFFFF 0%, #FDE047 45%, rgba(250, 204, 21, 0) 75%)',
            zIndex: 7,
          }}
        />
      )}

      {/* Cozy Woven Straw Nest Base */}
      <img
        src={`${base}mascot/egg/egg_nest.webp`}
        alt=""
        aria-hidden="true"
        draggable={false}
        className="absolute pointer-events-none select-none object-contain"
        style={{
          bottom: '4%',
          left: '11%',
          width: '78%',
          height: 'auto',
          zIndex: 1,
          ...lightLock,
        }}
      />

      {/* Stage 0–4 Whole Speckled Egg + Progressive Vector Cracks */}
      {showWholeEgg && (
        <div
          className={`relative pointer-events-none ${eggAnimClass}`}
          style={{
            width: '62%',
            height: '76%',
            marginBottom: '12%',
            zIndex: 2,
          }}
        >
          <img
            src={`${base}mascot/egg/egg_whole.webp`}
            alt=""
            aria-hidden="true"
            draggable={false}
            className="w-full h-full object-contain block select-none"
            style={lightLock}
          />

          {/* Progressive #3B2318 cracks + golden inner light peeking out */}
          {effectiveStage >= 1 && (
            <svg
              viewBox="0 0 100 120"
              className="absolute inset-0 w-full h-full pointer-events-none overflow-visible"
            >
              {effectiveStage >= 3 && (
                <path
                  d="M24 54 L39 58 L48 64 L41 74 L54 81 L67 74 L77 83"
                  fill="none"
                  stroke="#FACC15"
                  strokeWidth={effectiveStage >= 4 ? '6.5' : '4.2'}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeOpacity={effectiveStage >= 4 ? '0.88' : '0.55'}
                />
              )}
              {effectiveStage >= 1 && (
                <path
                  d="M50 48 L43 56 L50 63"
                  fill="none"
                  stroke="#3B2318"
                  strokeWidth="3.2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              )}
              {effectiveStage >= 2 && (
                <path
                  d="M50 63 L41 74 L54 81"
                  fill="none"
                  stroke="#3B2318"
                  strokeWidth="3.2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              )}
              {effectiveStage >= 3 && (
                <path
                  d="M54 81 L67 74 L77 83 M43 56 L24 54"
                  fill="none"
                  stroke="#3B2318"
                  strokeWidth="3.1"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              )}
              {effectiveStage >= 4 && (
                <path
                  d="M48 64 L57 52 L65 56 M41 74 L30 82"
                  fill="none"
                  stroke="#3B2318"
                  strokeWidth="2.8"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              )}
            </svg>
          )}
        </div>
      )}

      {/* Hatching Sequence: Cracked Bottom Cup + Emerging Celebrating Mascot + Popping Top Cap */}
      {showSplitShell && (
        <>
          {/* Emerging Hatched Mascot (hideDesk hides desk/chair so only baby mascot pops out of eggshell) */}
          <div
            className="absolute inset-x-0 flex items-center justify-center pointer-events-none animate-egg-emerge"
            style={{ bottom: '16%', zIndex: 3 }}
          >
            <RigbyAvatar
              mascotType={hatchedMascotType}
              variant={hatchedVariant}
              expression="celebrating"
              hideDesk={true}
              size={Math.round(size * 0.86)}
            />
          </div>

          {/* Broken Bottom Eggshell Cup sitting cleanly in front of lower nest */}
          <img
            src={`${base}mascot/egg/egg_shell_bottom.webp`}
            alt=""
            aria-hidden="true"
            draggable={false}
            className="absolute pointer-events-none select-none object-contain"
            style={{
              bottom: '12%',
              left: '21%',
              width: '58%',
              height: 'auto',
              zIndex: 4,
              ...lightLock,
            }}
          />

          {/* Popping Top Eggshell Cap */}
          {hatchPhase === 'popping' && (
            <img
              src={`${base}mascot/egg/egg_shell_top.webp`}
              alt=""
              aria-hidden="true"
              draggable={false}
              className="absolute pointer-events-none select-none object-contain animate-egg-cap-pop"
              style={{
                top: '4%',
                left: '21%',
                width: '58%',
                height: 'auto',
                zIndex: 6,
                ...lightLock,
              }}
            />
          )}

          {/* Flying Shell Shards & Pastel Confetti Stars */}
          {hatchPhase === 'popping' && (
            <div className="absolute inset-0 pointer-events-none" style={{ zIndex: 8 }}>
              {SHELL_SHARDS.map((s, idx) => (
                <span
                  key={`shard-${idx}`}
                  className="absolute left-1/2 top-1/2 block w-2 h-2 rounded-sm bg-[#FEF3C7] border border-[#3B2318] animate-egg-shard"
                  style={
                    {
                      '--tx': s.tx,
                      '--ty': s.ty,
                      '--rot': s.rot,
                      animationDelay: s.delay,
                    } as React.CSSProperties
                  }
                />
              ))}
              {CONFETTI_PARTICLES.map((p, idx) => (
                <span
                  key={`conf-${idx}`}
                  className="absolute left-1/2 top-1/2 text-xs font-black animate-egg-confetti"
                  style={
                    {
                      color: p.color,
                      textShadow: '0 1px 0 #3B2318',
                      '--tx': p.tx,
                      '--ty': p.ty,
                      animationDelay: p.delay,
                    } as React.CSSProperties
                  }
                >
                  {p.char}
                </span>
              ))}
            </div>
          )}
        </>
      )}

      {/* Incubation Ambient Sparkle Badge */}
      {effectiveStage >= 2 && hatchPhase === 'idle' && (
        <span
          className="absolute top-1 right-2 text-xs animate-capy-float pointer-events-none"
          style={{ zIndex: 5 }}
          aria-hidden="true"
        >
          ✨
        </span>
      )}
    </div>
  );
};
