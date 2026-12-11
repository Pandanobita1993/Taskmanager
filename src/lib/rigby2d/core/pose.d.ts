export class Pose {
  constructor(skeleton: any);
  world: Array<{ m00: number; m01: number; m10: number; m11: number; tx: number; ty: number; rotation(): number }>;
  attachments: Array<string | null>;
  setToSetup(skeleton: any): void;
  updateWorld(skeleton: any): void;
}
