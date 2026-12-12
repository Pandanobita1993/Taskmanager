export class WebGLRenderer {
  constructor(gl: WebGLRenderingContext | WebGL2RenderingContext);
  createTexture(
    image: HTMLImageElement | ImageBitmap,
    options?: { pma?: boolean; linear?: boolean; mipmaps?: boolean }
  ): unknown;
  imageTextures(
    images: Map<string, HTMLImageElement | ImageBitmap> | Record<string, HTMLImageElement | ImageBitmap>,
    options?: { pma?: boolean; linear?: boolean; mipmaps?: boolean }
  ): (name: string) => unknown;
  begin(width: number, height: number, camera?: { x: number; y: number; zoom: number }): void;
  drawSkeleton(skeleton: any, pose: any, textures: (name: string) => unknown): void;
  end(): void;
  dispose(): void;
}
