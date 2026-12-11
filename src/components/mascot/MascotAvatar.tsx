import React, { lazy, Suspense } from 'react';
import {
  ENABLE_EGG_INCUBATION,
  type MascotAccessoryId,
  type MascotEggIncubation,
  type MascotExpression,
  type MascotType,
  type MascotVariant,
} from '../../lib/mascot';
import { PuppetAvatar } from './PuppetAvatar';

const EggAvatar = lazy(() => import('./EggAvatar').then(m => ({ default: m.EggAvatar })));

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

  return <PuppetAvatar mascotType={mascotType} {...props} />;
};
