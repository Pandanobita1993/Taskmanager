import React, { lazy, Suspense, useState } from 'react';
import {
  ENABLE_EGG_INCUBATION,
  type MascotAccessoryId,
  type MascotEggIncubation,
  type MascotExpression,
  type MascotType,
  type MascotVariant,
} from '../../lib/mascot';
import { SPRITE_MASCOTS, SpriteAvatar } from './SpriteAvatar';

const CapybaraAvatar = lazy(() => import('./CapybaraAvatar').then(m => ({ default: m.CapybaraAvatar })));
const EggAvatar = lazy(() => import('./EggAvatar').then(m => ({ default: m.EggAvatar })));
const GoatAvatar = lazy(() => import('./GoatAvatar').then(m => ({ default: m.GoatAvatar })));
const ZodiacAvatar = lazy(() => import('./ZodiacAvatar').then(m => ({ default: m.ZodiacAvatar })));

interface MascotAvatarProps {
  mascotType?: MascotType;
  expression?: MascotExpression;
  accessory?: MascotAccessoryId;
  variant?: MascotVariant;
  eggIncubation?: MascotEggIncubation;
  size?: number;
  className?: string;
  withBadgeBg?: boolean;
  isPetting?: boolean;
}

export const MascotAvatar: React.FC<MascotAvatarProps> = ({
  mascotType = 'capybara',
  eggIncubation,
  ...props
}) => {
  const [spriteFailed, setSpriteFailed] = useState(false);

  if (ENABLE_EGG_INCUBATION && eggIncubation && !eggIncubation.hatched) {
    return (
      <Suspense fallback={<div style={{ width: props.size || 64, height: props.size || 64 }} />}>
        <EggAvatar
          streakDays={eggIncubation.streakDays}
          targetDays={eggIncubation.targetDays}
          size={props.size}
          className={props.className}
        />
      </Suspense>
    );
  }

  if (SPRITE_MASCOTS.has(mascotType) && !spriteFailed) {
    return <SpriteAvatar mascotType={mascotType} {...props} onError={() => setSpriteFailed(true)} />;
  }

  return (
    <Suspense fallback={<div style={{ width: props.size || 64, height: props.size || 64 }} />}>
      {mascotType === 'capybara' ? (
        <CapybaraAvatar {...props} />
      ) : mascotType === 'goat' ? (
        <GoatAvatar {...props} />
      ) : (
        <ZodiacAvatar species={mascotType} {...props} />
      )}
    </Suspense>
  );
};
