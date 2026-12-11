import React, { useEffect, useState } from 'react';
import type {
  MascotAccessoryId,
  MascotExpression,
  MascotType,
  MascotVariant,
} from '../../lib/mascot';
import { MascotAccessoryLayer } from './MascotAccessoryLayer';

/** Dedicated feminine head sprites (with baked eyelashes & pearl earrings) */
const DEDICATED_FEMININE_HEADS: ReadonlySet<string> = new Set([
  'tiger',
  'capybara',
  'buffalo',
  'cat',
]);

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

/**
 * Modular Paper-Doll 60 FPS Mascot Rig (Live2D / Spine 2D Cutout Style):
 * - 100% AI-painted cel-shaded parts (Head + Torso/Outfit + Left Arm + Right Arm + Legs/Shoes)
 * - Articulated GPU CSS transforms at exact neck & shoulder pivots
 * - Accessories mounted inside the HeadGroup so hats/glasses tilt in 100% sync with the head
 */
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

  // Periodic friendly wave every 6.5 - 12s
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
        }, 1200);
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
  const outfitKey = isFeminine ? 'female' : 'male';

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

  // For female: viewer-left arm is free to wave hello, viewer-right arm carries the chic handbag!
  // For male: viewer-right arm waves hello, viewer-left arm sways/cheers!
  const leftArmAnim = isFeminine
    ? isWaving
      ? 'puppet-arm-l-cheer'
      : isWorking
      ? 'puppet-arm-l-work'
      : isSleeping
      ? ''
      : 'puppet-arm-l-idle'
    : isCelebrating
    ? 'puppet-arm-l-cheer'
    : isWorking
    ? 'puppet-arm-l-work'
    : isSleeping
    ? ''
    : 'puppet-arm-l-idle';

  const rightArmAnim = isFeminine
    ? isCelebrating
      ? 'puppet-arm-r-work'
      : isSleeping
      ? ''
      : 'puppet-arm-r-idle'
    : isWaving
    ? 'puppet-arm-r-wave'
    : isWorking
    ? 'puppet-arm-r-work'
    : isSleeping
    ? ''
    : 'puppet-arm-r-idle';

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
      {/* LAYER 1: AI-painted Legs & Glossy Office Shoes / High Heels */}
      <img
        src={`${base}mascot/puppet/outfits/${outfitKey}_legs.webp`}
        alt=""
        aria-hidden="true"
        decoding="async"
        draggable={false}
        data-darkreader-ignore=""
        className="absolute pointer-events-none select-none"
        style={{
          ...lightLock,
          left: '50%',
          top: isFeminine ? '72%' : '87.5%',
          width: isFeminine ? '20.5%' : '35%',
          height: 'auto',
          transform: 'translateX(-50%)',
          zIndex: 1,
        }}
      />

      {/* LAYER 2A: AI-painted Left Arm (viewer's left — pivots cleanly inside left shoulder) */}
      <img
        src={`${base}mascot/puppet/outfits/${outfitKey}_arm_left.webp`}
        alt=""
        aria-hidden="true"
        decoding="async"
        draggable={false}
        data-darkreader-ignore=""
        className={`absolute pointer-events-none select-none ${leftArmAnim}`}
        style={{
          ...lightLock,
          left: isFeminine ? '24%' : '23%',
          top: isFeminine ? '48.5%' : '50%',
          width: isFeminine ? '17%' : '18%',
          height: 'auto',
          transformOrigin: '75% 18%',
          zIndex: 2,
        }}
      />

      {/* LAYER 2B: AI-painted Right Arm (viewer's right — male waves, female holds chic handbag!) */}
      <img
        src={`${base}mascot/puppet/outfits/${outfitKey}_arm_right.webp`}
        alt=""
        aria-hidden="true"
        decoding="async"
        draggable={false}
        data-darkreader-ignore=""
        className={`absolute pointer-events-none select-none ${rightArmAnim}`}
        style={{
          ...lightLock,
          left: isFeminine ? '58%' : '59%',
          top: isFeminine ? '49%' : '50%',
          width: isFeminine ? '23.5%' : '18%',
          height: 'auto',
          transformOrigin: '25% 18%',
          zIndex: 2,
        }}
      />

      {/* LAYER 3: AI-painted Breathing Office Torso (Vest+Trousers or Blazer+Skirt) */}
      <img
        src={`${base}mascot/puppet/outfits/${outfitKey}_torso.webp`}
        alt=""
        aria-hidden="true"
        decoding="async"
        draggable={false}
        data-darkreader-ignore=""
        className="absolute pointer-events-none select-none puppet-torso-breathe"
        style={{
          ...lightLock,
          left: isFeminine ? '34%' : '33.5%',
          top: isFeminine ? '45%' : '46%',
          width: isFeminine ? '32%' : '33%',
          height: 'auto',
          transformOrigin: '50% 85%',
          zIndex: 3,
        }}
      />

      {/* LAYER 4: Articulated 60 FPS Head Group (AI Head WebP + Head-Locked Accessories) */}
      <div
        className={`absolute pointer-events-none ${headAnim}`}
        style={{
          left: '21%',
          top: '2%',
          width: '58%',
          height: '58%',
          transformOrigin: '50% 90%',
          zIndex: 4,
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

        {/* Head-locked accessories tilt & nod in 100% sync with the head */}
        {accessory !== 'boba_tea' && (
          <MascotAccessoryLayer
            mascotType="puppet_head"
            accessory={accessory}
            variant={variant}
            hasDedicatedVariantSprite={hasDedicatedHead}
          />
        )}
      </div>

      {/* Side accessory (boba tea) */}
      {accessory === 'boba_tea' && (
        <div className="absolute inset-0 pointer-events-none" style={{ zIndex: 5 }}>
          <MascotAccessoryLayer
            mascotType={mascotType}
            accessory={accessory}
            variant={variant}
            hasDedicatedVariantSprite={true}
          />
        </div>
      )}

      {/* Expressive Floating Status Badges */}
      {isSleeping && (
        <span
          className="absolute top-1 right-1 text-xs font-extrabold text-indigo-600 animate-capy-zzz pointer-events-none"
          style={{ zIndex: 6 }}
          aria-hidden="true"
        >
          Zzz
        </span>
      )}
      {isAlert && (
        <span
          className="absolute top-0 right-1 flex h-5 w-5 items-center justify-center rounded-full bg-red-500 text-[11px] font-bold text-white pointer-events-none"
          style={{ zIndex: 6 }}
          aria-hidden="true"
        >
          !
        </span>
      )}
      {isWorking && (
        <span
          className="absolute -top-1 right-1 text-xs animate-capy-float pointer-events-none"
          style={{ zIndex: 6 }}
          aria-hidden="true"
        >
          ⚡
        </span>
      )}
      {isCoffee && (
        <span
          className="absolute -top-1 right-1 text-xs animate-capy-steam pointer-events-none"
          style={{ zIndex: 6 }}
          aria-hidden="true"
        >
          ☕
        </span>
      )}
      {isChill && (
        <span
          className="absolute -top-1 left-1 text-xs animate-capy-steam pointer-events-none"
          style={{ zIndex: 6 }}
          aria-hidden="true"
        >
          🎵
        </span>
      )}
      {isPetting && (
        <>
          <span
            className="absolute -top-2 left-2 text-sm animate-capy-heart pointer-events-none"
            style={{ zIndex: 6 }}
            aria-hidden="true"
          >
            🧡
          </span>
          <span
            className="absolute -top-1 right-3 text-xs animate-capy-heart pointer-events-none"
            style={{ animationDelay: '0.35s', zIndex: 6 }}
            aria-hidden="true"
          >
            ✨
          </span>
        </>
      )}
    </div>
  );
};
