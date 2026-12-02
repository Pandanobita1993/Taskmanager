import React, { useEffect, useState } from 'react';
import type { MascotAccessoryId, MascotExpression, MascotVariant } from '../../lib/mascot';
import { MascotAccessoryLayer } from './MascotAccessoryLayer';

/** Linh vật đã có bộ ảnh sprite (public/mascot/<id>_open.webp + <id>_closed.webp). */
export const SPRITE_MASCOTS: ReadonlySet<string> = new Set([
  'capybara',
  'rat',
  'buffalo',
  'tiger',
  'cat',
  'dragon',
  'snake',
  'horse',
  'goat',
  'monkey',
  'rooster',
  'dog',
  'pig',
  'panda',
  'fox',
  'rabbit',
  'penguin',
  'frog',
]);

/**
 * Bảng khai báo các phiên bản trang phục có sprite riêng theo từng loài
 * (public/mascot/<id>_<variant>_open.webp + <id>_<variant>_closed.webp).
 * Khi đổi giới tính/trang phục sẽ đổi thẳng sprite thay vì chỉ dán nơ/lông mi SVG.
 */
export const VARIANT_SPRITE_MAP: Readonly<Record<string, ReadonlyArray<MascotVariant>>> = {
  tiger: ['feminine'],
  capybara: ['feminine'],
  buffalo: ['feminine'],
  cat: ['feminine'],
};

export function hasDedicatedVariantSprite(mascotType: string, variant?: MascotVariant): boolean {
  if (!variant || variant === 'default') return false;
  return Boolean(VARIANT_SPRITE_MAP[mascotType]?.includes(variant));
}

export type MascotSheetAnim = 'idle' | 'working' | 'celebrating';

export interface MascotSheetConfig {
  /** Số frame trên dải ngang (mặc định 4 frame từ lưới 2x2). */
  frames: number;
  /** Tốc độ phát khung hình/giây (mặc định 4–6 FPS cho hoạt ảnh chibi mượt mà). */
  fps: number;
  /** Độ dịch chuyển dọc của đỉnh đầu theo từng frame (% chiều cao) để phụ kiện nhún đồng bộ. */
  frameDy?: readonly number[];
}

/**
 * Bảng đăng ký các bộ Sprite Sheet hoạt ảnh nhiều frame
 * (public/mascot/<spriteKey>_sheet_<anim>.webp, kích thước 1024x256 cho 4 frame).
 * Loài nào chưa có sheet sẽ tự động dùng cặp open/closed chớp mắt như cũ.
 */
export const SPRITE_SHEET_MAP: Readonly<
  Record<string, Partial<Record<MascotSheetAnim, MascotSheetConfig>>>
> = {
  cat_feminine: {
    idle: {
      frames: 4,
      fps: 3,
      frameDy: [0, 0, -2.3, -1.9],
    },
  },
};

interface SpriteAvatarProps {
  mascotType: string;
  expression?: MascotExpression;
  accessory?: MascotAccessoryId;
  variant?: MascotVariant;
  size?: number;
  className?: string;
  withBadgeBg?: boolean;
  isPetting?: boolean;
  /** Gọi khi ảnh sprite lỗi để quay lại bản SVG. */
  onError?: () => void;
}

export const SpriteAvatar: React.FC<SpriteAvatarProps> = ({
  mascotType,
  expression = 'happy',
  accessory = 'none',
  variant = 'default',
  size = 76,
  className = '',
  withBadgeBg = false,
  isPetting = false,
  onError,
}) => {
  const isCelebrating = expression === 'celebrating' || isPetting;
  const isSleeping = expression === 'sleeping' && !isPetting;
  const isAlert = expression === 'alert' && !isPetting;
  const isChill = expression === 'chill' && !isPetting;
  const isWorking = expression === 'working' && !isPetting;
  const isCoffee = expression === 'coffee' && !isPetting;

  const hasEyeAccessory = accessory === 'sunglasses' || accessory === 'nerd_glasses';
  const [blink, setBlink] = useState(false);
  const [idleHop, setIdleHop] = useState(false);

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

  useEffect(() => {
    if (isSleeping || isCelebrating || isAlert) return undefined;
    let hopTimer: number;
    let resetTimer: number;
    const scheduleHop = () => {
      hopTimer = window.setTimeout(() => {
        setIdleHop(true);
        resetTimer = window.setTimeout(() => {
          setIdleHop(false);
          scheduleHop();
        }, 700);
      }, 9000 + Math.random() * 7000);
    };
    scheduleHop();
    return () => {
      window.clearTimeout(hopTimer);
      window.clearTimeout(resetTimer);
      setIdleHop(false);
    };
  }, [isSleeping, isCelebrating, isAlert]);

  const eyesClosed = !hasEyeAccessory && (isSleeping || isCelebrating || isChill || blink);
  const base = import.meta.env.BASE_URL || '/';
  const hasDedicatedSprite = hasDedicatedVariantSprite(mascotType, variant);
  const spriteKey = hasDedicatedSprite ? `${mascotType}_${variant}` : mascotType;

  // Chọn Sprite Sheet hoạt ảnh (nếu loài hiện tại đã được đăng ký trong SPRITE_SHEET_MAP)
  const [sheetFailed, setSheetFailed] = useState(false);
  const [sheetFrame, setSheetFrame] = useState(0);
  const sheetRegistry = SPRITE_SHEET_MAP[spriteKey];
  const activeSheetAnim: MascotSheetAnim | null = !sheetRegistry || sheetFailed || isSleeping
    ? null
    : isCelebrating && sheetRegistry.celebrating
    ? 'celebrating'
    : isWorking && sheetRegistry.working
    ? 'working'
    : sheetRegistry.idle
    ? 'idle'
    : null;
  const activeSheet = activeSheetAnim ? sheetRegistry?.[activeSheetAnim] ?? null : null;

  useEffect(() => {
    setSheetFailed(false);
    setSheetFrame(0);
  }, [spriteKey, activeSheetAnim]);

  useEffect(() => {
    if (!activeSheet || activeSheet.frames <= 1) return undefined;
    const effectiveFps = isCelebrating ? activeSheet.fps * 1.6 : activeSheet.fps;
    const intervalMs = Math.max(80, Math.round(1000 / Math.max(1, effectiveFps)));
    const id = window.setInterval(() => {
      setSheetFrame((prev) => (prev + 1) % activeSheet.frames);
    }, intervalMs);
    return () => window.clearInterval(id);
  }, [activeSheet, isCelebrating]);

  const frameOffsetY = activeSheet?.frameDy?.[sheetFrame] ?? 0;

  const animClass = isCelebrating
    ? 'animate-capy-celebrate'
    : idleHop
    ? 'animate-capy-hop'
    : isSleeping
    ? 'animate-capy-breathe'
    : isAlert
    ? 'animate-capy-alert'
    : isWorking
    ? 'animate-capy-work'
    : isChill || isCoffee
    ? 'animate-capy-chill'
    : 'animate-capy-happy';

  const imgStyle: React.CSSProperties = {
    colorScheme: 'only light',
    forcedColorAdjust: 'none',
    filter: 'none',
  };

  return (
    <div
      className={`relative inline-flex items-center justify-center select-none ${animClass} ${className}`}
      style={{
        width: size,
        height: size,
        colorScheme: 'only light',
        forcedColorAdjust: 'none',
        ...(withBadgeBg
          ? { background: '#FFFFFF', borderRadius: '9999px', border: '3px solid #FDE68A' }
          : null),
      }}
    >
      {activeSheet && activeSheetAnim ? (
        <div
          className="absolute inset-0 overflow-hidden pointer-events-none"
          style={{ ...imgStyle, width: `${size}px`, height: `${size}px` }}
          data-darkreader-ignore=""
        >
          <img
            src={`${base}mascot/${spriteKey}_sheet_${activeSheetAnim}.webp`}
            alt={`Linh vật ${mascotType}`}
            width={size * activeSheet.frames}
            height={size}
            decoding="async"
            draggable={false}
            data-darkreader-ignore=""
            onError={() => setSheetFailed(true)}
            className="block pointer-events-none"
            style={{
              ...imgStyle,
              width: `${size * activeSheet.frames}px`,
              height: `${size}px`,
              maxWidth: 'none',
              maxHeight: 'none',
              transform: `translate3d(-${sheetFrame * size}px, 0, 0)`,
              willChange: 'transform',
            }}
          />
        </div>
      ) : (
        <>
          <img
            src={`${base}mascot/${spriteKey}_open.webp`}
            alt={`Linh vật ${mascotType}`}
            width={size}
            height={size}
            decoding="async"
            draggable={false}
            data-darkreader-ignore=""
            onError={onError}
            className="absolute inset-0 w-full h-full object-contain block pointer-events-none"
            style={{ ...imgStyle, opacity: eyesClosed ? 0 : 1 }}
          />
          <img
            src={`${base}mascot/${spriteKey}_closed.webp`}
            alt=""
            aria-hidden="true"
            width={size}
            height={size}
            decoding="async"
            draggable={false}
            data-darkreader-ignore=""
            onError={onError}
            className="absolute inset-0 w-full h-full object-contain block pointer-events-none"
            style={{ ...imgStyle, opacity: eyesClosed ? 1 : 0 }}
          />
        </>
      )}

      <MascotAccessoryLayer
        mascotType={mascotType}
        accessory={accessory}
        variant={variant}
        hasDedicatedVariantSprite={hasDedicatedSprite}
        frameOffsetY={frameOffsetY}
      />

      {isSleeping && (
        <span
          className="absolute top-1 right-2 text-xs font-extrabold text-indigo-600 animate-capy-zzz pointer-events-none"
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
