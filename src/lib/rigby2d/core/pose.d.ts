export class Pose {
  constructor(skeleton: any);
  world: Array<{ a: number; b: number; c: number; d: number; tx: number; ty: number; rotation(): number }>;
  attachment: Array<string | null>;
  reset(skeleton: any): void;
  setToSetup(skeleton: any): void;
  updateWorld(skeleton: any): void;
}
