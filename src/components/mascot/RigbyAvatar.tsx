import React, { useEffect, useRef, useState } from 'react';
import type {
  MascotAccessoryId,
  MascotExpression,
  MascotType,
  MascotVariant,
} from '../../lib/mascot';
import { imageLookup } from '../../lib/rigby2d/core/draw.js';
import { readSkeletonJson } from '../../lib/rigby2d/core/interop.js';
import { Pose } from '../../lib/rigby2d/core/pose.js';
import { AnimationState } from '../../lib/rigby2d/core/state.js';
import { WebGLRenderer } from '../../lib/rigby2d/webgl/renderer.js';
import { MascotAccessoryLayer } from './MascotAccessoryLayer';
import { PuppetAvatar } from './PuppetAvatar';

// Cache fetched rig JSONs & images globally
const rigJsonCache = new Map<string, Promise<unknown>>();
const imgCache = new Map<string, Promise<HTMLImageElement>>();

// Single shared offscreen WebGL context so 18+ or 50+ avatars on one page NEVER hit Chrome's 16-WebGL-context limit!
const SHARED_PX = 320;
const ASSET_VER = 'v3';
interface SharedWebGLContext {
  canvas: HTMLCanvasElement;
  gl: WebGLRenderingContext | WebGL2RenderingContext;
  renderer: WebGLRenderer;
  texCache: Map<string, unknown>;
}
let sharedWebGL: SharedWebGLContext | null | undefined = undefined;

function getSharedWebGL(): SharedWebGLContext | null {
  if (sharedWebGL !== undefined) return sharedWebGL;
  try {
    const offscreen = document.createElement('canvas');
    offscreen.width = SHARED_PX;
    offscreen.height = SHARED_PX;
    const gl =
      offscreen.getContext('webgl2', { alpha: true, premultipliedAlpha: true, antialias: true }) ??
      offscreen.getContext('webgl', { alpha: true, premultipliedAlpha: true, antialias: true });
    if (!gl) {
      sharedWebGL = null;
      return null;
    }
    const renderer = new WebGLRenderer(gl);
    sharedWebGL = { canvas: offscreen, gl, renderer, texCache: new Map() };
    return sharedWebGL;
  } catch {
    sharedWebGL = null;
    return null;
  }
}

function getCachedTexture(shared: SharedWebGLContext, url: string, img: HTMLImageElement): unknown {
  let tex = shared.texCache.get(url);
  if (!tex) {
    tex = shared.renderer.createTexture(img, { linear: true, mipmaps: false, pma: false });
    shared.texCache.set(url, tex);
  }
  return tex;
}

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
  hideDesk?: boolean;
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
  hideDesk = false,
}) => {
  const isFeminine = variant === 'feminine';
  const isCelebrating = expression === 'celebrating' || isPetting;
  const isSleeping = expression === 'sleeping' && !isPetting;
  const isAlert = expression === 'alert' && !isPetting;
  const isChill = expression === 'chill' && !isPetting;
  const isWorking = expression === 'working' && !isPetting;
  const isCoffee = expression === 'coffee' && !isPetting;

  const hasEyeAccessory = accessory === 'sunglasses' || accessory === 'nerd_glasses';
  const isSnake = mascotType === 'snake';
  const isBird = mascotType === 'rooster' || mascotType === 'penguin';
  const headKey = mascotType;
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

    const init = async () => {
      const shared = getSharedWebGL();
      const ctx2d = canvas.getContext('2d');
      if (!shared || !ctx2d) {
        setWebglFailed(true);
        return;
      }

      const { gl, renderer } = shared;
      let sk: any;
      const texEntries: Array<[string, string, HTMLImageElement]> = [];

      if (isSnake) {
        const urls = {
          rig: `${base}mascot/puppet/rigs/office_snake_${outfitKey}.json?v=${ASSET_VER}`,
          desk: `${base}mascot/puppet/outfits/desk_front.webp?v=${ASSET_VER}`,
          chair: `${base}mascot/puppet/outfits/desk_chair.webp?v=${ASSET_VER}`,
          torso: `${base}mascot/puppet/outfits/snake_torso_${outfitKey}.webp?v=${ASSET_VER}`,
          tailType: `${base}mascot/puppet/outfits/snake_tail_type.webp?v=${ASSET_VER}`,
          tailWave: `${base}mascot/puppet/outfits/snake_tail_wave.webp?v=${ASSET_VER}`,
          tailCoffee: `${base}mascot/puppet/outfits/snake_tail_coffee.webp?v=${ASSET_VER}`,
          headOpen: `${base}mascot/puppet/heads/${headKey}_open.webp?v=${ASSET_VER}`,
          headClosed: `${base}mascot/puppet/heads/${headKey}_closed.webp?v=${ASSET_VER}`,
        };
        const [
          rigJson,
          deskFrontImg,
          deskChairImg,
          snakeTorsoImg,
          tailTypeImg,
          tailWaveImg,
          tailCoffeeImg,
          headOpenImg,
          headClosedImg,
        ] = await Promise.all([
          fetchRigJson(urls.rig),
          loadImage(urls.desk),
          loadImage(urls.chair),
          loadImage(urls.torso),
          loadImage(urls.tailType),
          loadImage(urls.tailWave),
          loadImage(urls.tailCoffee),
          loadImage(urls.headOpen),
          loadImage(urls.headClosed),
        ]);
        if (cancelled) return;

        sk = readSkeletonJson(rigJson, `office_snake_${outfitKey}`).skeleton;
        texEntries.push(
          ['desk_front', urls.desk, deskFrontImg],
          ['desk_chair', urls.chair, deskChairImg],
          [`snake_torso_${outfitKey}`, urls.torso, snakeTorsoImg],
          ['snake_tail_type', urls.tailType, tailTypeImg],
          ['snake_tail_wave', urls.tailWave, tailWaveImg],
          ['snake_tail_coffee', urls.tailCoffee, tailCoffeeImg],
          ['head_open', urls.headOpen, headOpenImg],
          ['head_closed', urls.headClosed, headClosedImg]
        );
      } else if (isBird) {
        const urls = {
          rig: `${base}mascot/puppet/rigs/office_bird_${outfitKey}.json?v=${ASSET_VER}`,
          desk: `${base}mascot/puppet/outfits/desk_front.webp?v=${ASSET_VER}`,
          chair: `${base}mascot/puppet/outfits/desk_chair.webp?v=${ASSET_VER}`,
          torso: `${base}mascot/puppet/outfits/${outfitKey}_torso.webp?v=${ASSET_VER}`,
          wingL: `${base}mascot/puppet/outfits/${mascotType}_wing_type_l.webp?v=${ASSET_VER}`,
          wingR: `${base}mascot/puppet/outfits/${mascotType}_wing_type_r.webp?v=${ASSET_VER}`,
          wingCoffee: `${base}mascot/puppet/outfits/${mascotType}_wing_coffee_r.webp?v=${ASSET_VER}`,
          headOpen: `${base}mascot/puppet/heads/${headKey}_open.webp?v=${ASSET_VER}`,
          headClosed: `${base}mascot/puppet/heads/${headKey}_closed.webp?v=${ASSET_VER}`,
        };
        const [
          rigJson,
          deskFrontImg,
          deskChairImg,
          torsoImg,
          wingTypeLImg,
          wingTypeRImg,
          wingCoffeeRImg,
          headOpenImg,
          headClosedImg,
        ] = await Promise.all([
          fetchRigJson(urls.rig),
          loadImage(urls.desk),
          loadImage(urls.chair),
          loadImage(urls.torso),
          loadImage(urls.wingL),
          loadImage(urls.wingR),
          loadImage(urls.wingCoffee),
          loadImage(urls.headOpen),
          loadImage(urls.headClosed),
        ]);
        if (cancelled) return;

        sk = readSkeletonJson(rigJson, `office_${outfitKey}`).skeleton;
        texEntries.push(
          ['desk_front', urls.desk, deskFrontImg],
          ['desk_chair', urls.chair, deskChairImg],
          [`${outfitKey}_torso`, urls.torso, torsoImg],
          [`${outfitKey}_arm_type_down_l`, urls.wingL, wingTypeLImg],
          [`${outfitKey}_arm_type_down_r`, urls.wingR, wingTypeRImg],
          [`${outfitKey}_arm_coffee_r`, urls.wingCoffee, wingCoffeeRImg],
          ['head_open', urls.headOpen, headOpenImg],
          ['head_closed', urls.headClosed, headClosedImg]
        );
      } else {
        const urls = {
          rig: `${base}mascot/puppet/rigs/office_${outfitKey}.json?v=${ASSET_VER}`,
          desk: `${base}mascot/puppet/outfits/desk_front.webp?v=${ASSET_VER}`,
          chair: `${base}mascot/puppet/outfits/desk_chair.webp?v=${ASSET_VER}`,
          torso: `${base}mascot/puppet/outfits/${outfitKey}_torso.webp?v=${ASSET_VER}`,
          coffeeR: `${base}mascot/puppet/outfits/${outfitKey}_arm_coffee_r.webp?v=${ASSET_VER}`,
          waveR: `${base}mascot/puppet/outfits/${outfitKey}_arm_wave_r.webp?v=${ASSET_VER}`,
          cheerR: `${base}mascot/puppet/outfits/${outfitKey}_arm_cheer_r.webp?v=${ASSET_VER}`,
          cheerL: `${base}mascot/puppet/outfits/${outfitKey}_arm_cheer_l.webp?v=${ASSET_VER}`,
          workL: `${base}mascot/puppet/outfits/${outfitKey}_arm_work_l.webp?v=${ASSET_VER}`,
          workR: `${base}mascot/puppet/outfits/${outfitKey}_arm_work_r.webp?v=${ASSET_VER}`,
          typeL: `${base}mascot/puppet/outfits/${outfitKey}_arm_type_down_l.webp?v=${ASSET_VER}`,
          typeR: `${base}mascot/puppet/outfits/${outfitKey}_arm_type_down_r.webp?v=${ASSET_VER}`,
          headOpen: `${base}mascot/puppet/heads/${headKey}_open.webp?v=${ASSET_VER}`,
          headClosed: `${base}mascot/puppet/heads/${headKey}_closed.webp?v=${ASSET_VER}`,
        };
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
          fetchRigJson(urls.rig),
          loadImage(urls.desk),
          loadImage(urls.chair),
          loadImage(urls.torso),
          loadImage(urls.coffeeR),
          loadImage(urls.waveR),
          loadImage(urls.cheerR),
          loadImage(urls.cheerL),
          loadImage(urls.workL),
          loadImage(urls.workR),
          loadImage(urls.typeL),
          loadImage(urls.typeR),
          loadImage(urls.headOpen),
          loadImage(urls.headClosed),
        ]);
        if (cancelled) return;

        sk = readSkeletonJson(rigJson, `office_${outfitKey}`).skeleton;
        texEntries.push(
          ['desk_front', urls.desk, deskFrontImg],
          ['desk_chair', urls.chair, deskChairImg],
          [`${outfitKey}_torso`, urls.torso, torsoImg],
          [`${outfitKey}_arm_coffee_r`, urls.coffeeR, armCoffeeRImg],
          [`${outfitKey}_arm_wave_r`, urls.waveR, armWaveRImg],
          [`${outfitKey}_arm_cheer_r`, urls.cheerR, armCheerRImg],
          [`${outfitKey}_arm_cheer_l`, urls.cheerL, armCheerLImg],
          [`${outfitKey}_arm_work_l`, urls.workL, armWorkLImg],
          [`${outfitKey}_arm_work_r`, urls.workR, armWorkRImg],
          [`${outfitKey}_arm_type_down_l`, urls.typeL, armTypeDownLImg],
          [`${outfitKey}_arm_type_down_r`, urls.typeR, armTypeDownRImg],
          ['head_open', urls.headOpen, headOpenImg],
          ['head_closed', urls.headClosed, headClosedImg]
        );
      }

      const texMap = new Map<string, unknown>();
      for (const [slotKey, url, img] of texEntries) {
        texMap.set(slotKey, getCachedTexture(shared, url, img));
      }
      const textures = imageLookup(texMap);

      const pose = new Pose(sk);
      const state = new AnimationState();

      const slotIdx = (name: string) => sk.slots.findIndex((s: { name: string }) => s.name === name);
      const headSlotIdx = slotIdx('head');
      const deskSlotIdx = slotIdx('desk_front');
      const chairSlotIdx = slotIdx('desk_chair');
      const poseArmLSlotIdx = slotIdx('pose_arm_l');
      const poseArmRSlotIdx = slotIdx('pose_arm_r');
      const snakeTailBackSlotIdx = slotIdx('snake_tail_back');
      const snakeTailFrontSlotIdx = slotIdx('snake_tail_front');
      const snakeTailSlotIdx = slotIdx('snake_tail');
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

          // Swap species-aware limb attachments cleanly per active animation!
          const anim = currentAnimRef.current;
          if (isSnake && (snakeTailBackSlotIdx >= 0 || snakeTailFrontSlotIdx >= 0)) {
            if (anim === 'working' || anim === 'sleeping') {
              if (snakeTailBackSlotIdx >= 0) pose.attachment[snakeTailBackSlotIdx] = null;
              if (snakeTailFrontSlotIdx >= 0) pose.attachment[snakeTailFrontSlotIdx] = 'type';
            } else if (anim === 'wave' || anim === 'celebrating' || anim === 'alert') {
              if (snakeTailBackSlotIdx >= 0) pose.attachment[snakeTailBackSlotIdx] = 'wave';
              if (snakeTailFrontSlotIdx >= 0) pose.attachment[snakeTailFrontSlotIdx] = null;
            } else {
              if (snakeTailBackSlotIdx >= 0) pose.attachment[snakeTailBackSlotIdx] = 'coffee';
              if (snakeTailFrontSlotIdx >= 0) pose.attachment[snakeTailFrontSlotIdx] = null;
            }
          } else if (isSnake && snakeTailSlotIdx >= 0) {
            if (anim === 'working' || anim === 'sleeping') {
              pose.attachment[snakeTailSlotIdx] = 'type';
            } else if (anim === 'wave' || anim === 'celebrating' || anim === 'alert') {
              pose.attachment[snakeTailSlotIdx] = 'wave';
            } else {
              pose.attachment[snakeTailSlotIdx] = 'coffee';
            }
          } else if (isBird && poseArmLSlotIdx >= 0 && poseArmRSlotIdx >= 0) {
            if (anim === 'celebrating' || anim === 'alert') {
              pose.attachment[poseArmLSlotIdx] = 'wing_flap';
              pose.attachment[poseArmRSlotIdx] = 'wing_flap';
            } else if (anim === 'wave') {
              pose.attachment[poseArmLSlotIdx] = 'type_down';
              pose.attachment[poseArmRSlotIdx] = 'wing_flap';
            } else if (anim === 'working' || anim === 'sleeping') {
              pose.attachment[poseArmLSlotIdx] = 'type_down';
              pose.attachment[poseArmRSlotIdx] = 'type_down';
            } else {
              pose.attachment[poseArmLSlotIdx] = 'type_down';
              pose.attachment[poseArmRSlotIdx] = 'coffee';
            }
          } else if (poseArmLSlotIdx >= 0 && poseArmRSlotIdx >= 0) {
            if (anim === 'wave') {
              pose.attachment[poseArmLSlotIdx] = 'work';
              pose.attachment[poseArmRSlotIdx] = 'wave';
            } else if (anim === 'celebrating' || anim === 'alert') {
              pose.attachment[poseArmLSlotIdx] = 'cheer';
              pose.attachment[poseArmRSlotIdx] = 'cheer';
            } else if (anim === 'working' || anim === 'sleeping') {
              pose.attachment[poseArmLSlotIdx] = 'type_down';
              pose.attachment[poseArmRSlotIdx] = 'type_down';
            } else {
              // idle / relaxed / coffee / chill: resting left paw calmly on desk + sipping iced boba!
              pose.attachment[poseArmLSlotIdx] = 'type_down';
              pose.attachment[poseArmRSlotIdx] = 'coffee';
            }
          }

          if (hideDesk) {
            if (deskSlotIdx >= 0) pose.attachment[deskSlotIdx] = null;
            if (chairSlotIdx >= 0) pose.attachment[chairSlotIdx] = null;
          }

          if (headSlotIdx >= 0) {
            pose.attachment[headSlotIdx] = eyesClosedRef.current ? 'head_closed' : 'head';
          }
          pose.updateWorld(sk);

          // Render onto the single shared offscreen WebGL canvas, then immediately blit onto this avatar's 2D canvas!
          gl.viewport(0, 0, SHARED_PX, SHARED_PX);
          gl.clearColor(0, 0, 0, 0);
          gl.clear(gl.COLOR_BUFFER_BIT);

          const worldSpan = 340;
          const zoom = SHARED_PX / worldSpan;
          renderer.begin(SHARED_PX, SHARED_PX, { x: 0, y: 152, zoom });
          renderer.drawSkeleton(sk, pose, textures);
          renderer.end();

          ctx2d.clearRect(0, 0, pxSize, pxSize);
          ctx2d.drawImage(shared.canvas, 0, 0, SHARED_PX, SHARED_PX, 0, 0, pxSize, pxSize);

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
    };
  }, [base, hideDesk, isBird, isSnake, mascotType, outfitKey, headKey, size, webglFailed]);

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
            hasDedicatedVariantSprite={false}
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
