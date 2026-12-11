import React, { useEffect, useRef, useState } from 'react';
import type {
  MascotAccessoryId,
  MascotExpression,
  MascotType,
  MascotVariant,
} from '../../lib/mascot';
import { readSkeletonJson } from '../../lib/rigby2d/core/interop.js';
import { Pose } from '../../lib/rigby2d/core/pose.js';
import { AnimationState } from '../../lib/rigby2d/core/state.js';
import { WebGLRenderer } from '../../lib/rigby2d/webgl/renderer.js';
import { MascotAccessoryLayer } from './MascotAccessoryLayer';
import { PuppetAvatar } from './PuppetAvatar';

const DEDICATED_FEMININE_HEADS: ReadonlySet<string> = new Set([
  'tiger',
  'capybara',
  'buffalo',
  'cat',
]);

// Cache fetched rig JSONs so switching species/outfits is instant
const rigJsonCache = new Map<string, Promise<unknown>>();
const imgCache = new Map<string, Promise<HTMLImageElement>>();

function fetchRigJson(url: string): Promise<unknown> {
  let p = rigJsonCache.get(url);
  if (!p) {
    p = fetch(url).then((r) => {
      if (!r.ok) throw new Error(`Failed to load rig ${url}`);
      return r.json();
    });
    rigJsonCache.set(url, p);
  }
  return p;
}

function loadImage(url: string): Promise<HTMLImageElement> {
  let p = imgCache.get(url);
  if (!p) {
    p = new Promise<HTMLImageElement>((resolve, reject) => {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.decoding = 'async';
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error(`Failed to load image ${url}`));
      img.src = url;
    });
    imgCache.set(url, p);
  }
  return p;
}

interface RigbyAvatarProps {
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
 * 60 FPS Rigby2D WebGL Skeletal + Deformable Weighted Mesh + 2-Bone IK Mascot Player.
 * Loads a shared Male/Female Rigby2D rig (.json) and dynamically swaps any of the 18 species'
 * AI-painted head textures at runtime with smooth crossfade animation blending.
 * Falls back gracefully to PuppetAvatar if WebGL is unavailable.
 */
export const RigbyAvatar: React.FC<RigbyAvatarProps> = ({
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
  const hasDedicatedHead = isFeminine && DEDICATED_FEMININE_HEADS.has(mascotType);
  const headKey = hasDedicatedHead ? `${mascotType}_feminine` : mascotType;
  const outfitKey = isFeminine ? 'female' : 'male';
  const base = import.meta.env.BASE_URL || '/';

  const [webglFailed, setWebglFailed] = useState(false);
  const [isHovered, setIsHovered] = useState(false);
  const [idleWave, setIdleWave] = useState(false);
  const [blink, setBlink] = useState(false);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const accHeadRef = useRef<HTMLDivElement | null>(null);
  const eyesClosedRef = useRef(false);
  const targetAnimRef = useRef<string>('idle');
  const currentAnimRef = useRef<string>('');

  // Resolve active Rigby2D animation name
  const activeAnim = isCelebrating
    ? 'celebrating'
    : isSleeping
    ? 'sleeping'
    : isAlert
    ? 'alert'
    : isHovered || idleWave
    ? 'wave'
    : isWorking
    ? 'working'
    : 'idle';

  const eyesClosed = !hasEyeAccessory && (isSleeping || isCelebrating || isChill || blink);
  eyesClosedRef.current = eyesClosed;
  targetAnimRef.current = activeAnim;

  // Natural eye blink every 2.6 - 5.2s
  useEffect(() => {
    if (hasEyeAccessory || isSleeping || isCelebrating || isChill) return undefined;
    let t1: number;
    let t2: number;
    const sched = () => {
      t1 = window.setTimeout(() => {
        setBlink(true);
        t2 = window.setTimeout(() => {
          setBlink(false);
          sched();
        }, 160);
      }, 2600 + Math.random() * 2600);
    };
    sched();
    return () => {
      window.clearTimeout(t1);
      window.clearTimeout(t2);
      setBlink(false);
    };
  }, [hasEyeAccessory, isSleeping, isCelebrating, isChill]);

  // Periodic friendly 2-bone IK wave every 7 - 12s
  useEffect(() => {
    if (isSleeping || isAlert || isWorking || isCelebrating) return undefined;
    let t1: number;
    let t2: number;
    const sched = () => {
      t1 = window.setTimeout(() => {
        setIdleWave(true);
        t2 = window.setTimeout(() => {
          setIdleWave(false);
          sched();
        }, 1550);
      }, 7000 + Math.random() * 5500);
    };
    sched();
    return () => {
      window.clearTimeout(t1);
      window.clearTimeout(t2);
      setIdleWave(false);
    };
  }, [isSleeping, isAlert, isWorking, isCelebrating]);

  // Mount Rigby2D WebGL skeleton & 60 FPS RAF loop
  useEffect(() => {
    if (webglFailed) return undefined;
    const canvas = canvasRef.current;
    if (!canvas) return undefined;

    let cancelled = false;
    let rafId = 0;
    let cleanupRenderer: (() => void) | null = null;

    const init = async () => {
      const gl =
        canvas.getContext('webgl2', { alpha: true, premultipliedAlpha: true, antialias: true }) ??
        canvas.getContext('webgl', { alpha: true, premultipliedAlpha: true, antialias: true });
      if (!gl) {
        setWebglFailed(true);
        return;
      }

      const [
        rigJson,
        deskFrontImg,
        deskChairImg,
        torsoImg,
        armCoffeeRImg,
        armWaveRImg,
        armCheerRImg,
        armCheerLImg,
        armWorkLImg,
        armWorkRImg,
        armTypeDownLImg,
        armTypeDownRImg,
        headOpenImg,
        headClosedImg,
      ] = await Promise.all([
        fetchRigJson(`${base}mascot/puppet/rigs/office_${outfitKey}.json`),
        loadImage(`${base}mascot/puppet/outfits/desk_front.webp`),
        loadImage(`${base}mascot/puppet/outfits/desk_chair.webp`),
        loadImage(`${base}mascot/puppet/outfits/${outfitKey}_torso.webp`),
        loadImage(`${base}mascot/puppet/outfits/${outfitKey}_arm_coffee_r.webp`),
        loadImage(`${base}mascot/puppet/outfits/${outfitKey}_arm_wave_r.webp`),
        loadImage(`${base}mascot/puppet/outfits/${outfitKey}_arm_cheer_r.webp`),
        loadImage(`${base}mascot/puppet/outfits/${outfitKey}_arm_cheer_l.webp`),
        loadImage(`${base}mascot/puppet/outfits/${outfitKey}_arm_work_l.webp`),
        loadImage(`${base}mascot/puppet/outfits/${outfitKey}_arm_work_r.webp`),
        loadImage(`${base}mascot/puppet/outfits/${outfitKey}_arm_type_down_l.webp`),
        loadImage(`${base}mascot/puppet/outfits/${outfitKey}_arm_type_down_r.webp`),
        loadImage(`${base}mascot/puppet/heads/${headKey}_open.webp`),
        loadImage(`${base}mascot/puppet/heads/${headKey}_closed.webp`),
      ]);
      if (cancelled) return;

      const sk = readSkeletonJson(rigJson, `office_${outfitKey}`).skeleton;
      const pose = new Pose(sk);
      const state = new AnimationState();
      const renderer = new WebGLRenderer(gl);
      cleanupRenderer = () => renderer.dispose();

      const textures = renderer.imageTextures(
        new Map<string, HTMLImageElement>([
          ['desk_front', deskFrontImg],
          ['desk_chair', deskChairImg],
          [`${outfitKey}_torso`, torsoImg],
          [`${outfitKey}_arm_coffee_r`, armCoffeeRImg],
          [`${outfitKey}_arm_wave_r`, armWaveRImg],
          [`${outfitKey}_arm_cheer_r`, armCheerRImg],
          [`${outfitKey}_arm_cheer_l`, armCheerLImg],
          [`${outfitKey}_arm_work_l`, armWorkLImg],
          [`${outfitKey}_arm_work_r`, armWorkRImg],
          [`${outfitKey}_arm_type_down_l`, armTypeDownLImg],
          [`${outfitKey}_arm_type_down_r`, armTypeDownRImg],
          ['head_open', headOpenImg],
          ['head_closed', headClosedImg],
        ]),
        { linear: true, mipmaps: false, pma: false }
      );

      const slotIdx = (name: string) => sk.slots.findIndex((s: { name: string }) => s.name === name);
      const headSlotIdx = slotIdx('head');
      const poseArmLSlotIdx = slotIdx('pose_arm_l');
      const poseArmRSlotIdx = slotIdx('pose_arm_r');
      const headBoneIdx = sk.bones.findIndex((b: { name: string }) => b.name === 'head');
      const setupHeadWorld = (() => {
        pose.setToSetup(sk);
        const w = headBoneIdx >= 0 ? pose.world[headBoneIdx] : null;
        return w ? { tx: w.tx, ty: w.ty, rot: w.rotation() } : { tx: 0, ty: 150, rot: 0 };
      })();

      currentAnimRef.current = targetAnimRef.current;
      state.play(sk, currentAnimRef.current, true, 0);

      let lastTime = performance.now();
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const pxSize = Math.round(size * dpr);
      canvas.width = pxSize;
      canvas.height = pxSize;

      const frame = (now: number) => {
        if (cancelled) return;
        try {
          const dt = Math.min(0.05, Math.max(0, (now - lastTime) / 1000));
          lastTime = now;

          // Smooth 0.22s crossfade blend whenever target animation changes!
          if (targetAnimRef.current !== currentAnimRef.current) {
            currentAnimRef.current = targetAnimRef.current;
            state.setAnimation(sk, 0, currentAnimRef.current, true, 0.22);
          }

          state.update(dt);
          pose.reset(sk);
          state.apply(sk, pose);

          // Swap seated desk-buddy arm poses cleanly per active animation!
          const anim = currentAnimRef.current;
          if (poseArmLSlotIdx >= 0 && poseArmRSlotIdx >= 0) {
            if (anim === 'wave') {
              pose.attachment[poseArmLSlotIdx] = 'work';
              pose.attachment[poseArmRSlotIdx] = 'wave';
            } else if (anim === 'celebrating' || anim === 'alert') {
              pose.attachment[poseArmLSlotIdx] = 'cheer';
              pose.attachment[poseArmRSlotIdx] = 'cheer';
            } else if (anim === 'working') {
              pose.attachment[poseArmLSlotIdx] = 'type_down';
              pose.attachment[poseArmRSlotIdx] = 'type_down';
            } else if (anim === 'sleeping') {
              pose.attachment[poseArmLSlotIdx] = 'work';
              pose.attachment[poseArmRSlotIdx] = 'work';
            } else {
              // idle / relaxed / coffee / chill: sipping iced coffee / boba at the desk!
              pose.attachment[poseArmLSlotIdx] = 'work';
              pose.attachment[poseArmRSlotIdx] = 'coffee';
            }
          }

          if (headSlotIdx >= 0) {
            pose.attachment[headSlotIdx] = eyesClosedRef.current ? 'head_closed' : 'head';
          }
          pose.updateWorld(sk);

          gl.viewport(0, 0, pxSize, pxSize);
          gl.clearColor(0, 0, 0, 0);
          gl.clear(gl.COLOR_BUFFER_BIT);

          // Seated Desk-Buddy framing: fits full wooden desk + laptop + raised waving/cheering/coffee hands cleanly
          const worldSpan = 340;
          const zoom = pxSize / worldSpan;
          renderer.begin(pxSize, pxSize, { x: 0, y: 152, zoom });
          renderer.drawSkeleton(sk, pose, textures);
          renderer.end();

          // Sync Head-Locked Accessory overlay to live Rigby2D head bone transform!
          if (accHeadRef.current && headBoneIdx >= 0) {
            const hw = pose.world[headBoneIdx];
            const dxPx = ((hw.tx - setupHeadWorld.tx) / worldSpan) * size;
            const dyPx = -((hw.ty - setupHeadWorld.ty) / worldSpan) * size;
            const dRot = -(hw.rotation() - setupHeadWorld.rot);
            accHeadRef.current.style.transform = `translate3d(${dxPx.toFixed(2)}px, ${dyPx.toFixed(2)}px, 0) rotate(${dRot.toFixed(2)}deg)`;
          }

          rafId = window.requestAnimationFrame(frame);
        } catch {
          if (!cancelled) setWebglFailed(true);
        }
      };

      rafId = window.requestAnimationFrame(frame);
    };

    init().catch(() => {
      if (!cancelled) setWebglFailed(true);
    });

    return () => {
      cancelled = true;
      if (rafId) window.cancelAnimationFrame(rafId);
      cleanupRenderer?.();
    };
  }, [base, outfitKey, headKey, size, webglFailed]);

  if (webglFailed) {
    return (
      <PuppetAvatar
        mascotType={mascotType}
        expression={expression}
        accessory={accessory}
        variant={variant}
        size={size}
        className={className}
        withBadgeBg={withBadgeBg}
        isPetting={isPetting}
      />
    );
  }

  const lightLock: React.CSSProperties = {
    colorScheme: 'only light',
    forcedColorAdjust: 'none',
    filter: 'none',
  };

  return (
    <div
      onMouseEnter={() => setIsHovered(true)}
      onMouseLeave={() => setIsHovered(false)}
      className={`relative inline-flex items-center justify-center select-none ${className}`}
      style={{
        width: size,
        height: size,
        ...lightLock,
        ...(withBadgeBg
          ? { background: '#FFFFFF', borderRadius: '9999px', border: '3px solid #FDE68A' }
          : null),
      }}
    >
      <canvas
        ref={canvasRef}
        data-darkreader-ignore=""
        className="absolute inset-0 w-full h-full pointer-events-none block"
        style={lightLock}
        aria-label={`Linh vật ${mascotType}`}
      />

      {/* Head-locked Accessories synced to Rigby2D head bone */}
      {accessory !== 'boba_tea' && (
        <div
          ref={accHeadRef}
          className="absolute pointer-events-none"
          style={{
            left: '18%',
            top: '5%',
            width: '64%',
            height: '64%',
            transformOrigin: '50% 88%',
            zIndex: 4,
            ...lightLock,
          }}
        >
          <MascotAccessoryLayer
            mascotType="puppet_head"
            accessory={accessory}
            variant={variant}
            hasDedicatedVariantSprite={hasDedicatedHead}
          />
        </div>
      )}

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
