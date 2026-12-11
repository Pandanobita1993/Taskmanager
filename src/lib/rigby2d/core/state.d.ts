export class AnimationState {
  play(skeleton: any, name: string, loop?: boolean, track?: number): void;
  setAnimation(skeleton: any, track: number, name: string, loop?: boolean, mix?: number): void;
  update(dt: number): void;
  apply(skeleton: any, pose: any): void;
  stop(): void;
}
