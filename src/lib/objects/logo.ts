import * as THREE from "three";

/** Side of the square canvas a logo is drawn into. */
const LOGO_TEXTURE_SIZE = 256;
/** Largest side of the logo, as a fraction of the canvas. */
const LOGO_FILL = 0.82;
/** The logo must also fit in this circle (fraction of the canvas): the
 *  front of the sphere maps to a disc of radius 0.5, so corners of square
 *  logos would otherwise be cut off. */
const LOGO_RADIUS = 0.44;
/** Disc behind the logo, so dark and light logos both read well. */
export const LOGO_BACKGROUND = "#eef2f7";

/**
 * Creates the texture for an image URL. Returns `null` when textures can't
 * be produced in this environment (no DOM / no 2D canvas); the nucleus then
 * keeps its plain material.
 */
export type LogoTextureFactory = (
  url: string,
  onError: () => void,
) => THREE.Texture | null;

/**
 * Default factory (browser): draws the image centred, "contained", on a
 * light background. The texture is returned immediately (background only)
 * and refreshed once the image has loaded.
 */
export const canvasLogoTexture: LogoTextureFactory = (url, onError) => {
  if (typeof document === "undefined" || typeof Image === "undefined") {
    return null;
  }
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = LOGO_TEXTURE_SIZE;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;

  ctx.fillStyle = LOGO_BACKGROUND;
  ctx.fillRect(0, 0, LOGO_TEXTURE_SIZE, LOGO_TEXTURE_SIZE);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;

  const img = new Image();
  img.crossOrigin = "anonymous";
  img.decoding = "async";
  img.onload = () => {
    // SVGs without width/height report 0: treat them as square.
    const w = img.naturalWidth || LOGO_TEXTURE_SIZE;
    const h = img.naturalHeight || LOGO_TEXTURE_SIZE;
    const box = LOGO_TEXTURE_SIZE * LOGO_FILL;
    const radius = LOGO_TEXTURE_SIZE * LOGO_RADIUS;
    const scale = Math.min(box / w, box / h, (2 * radius) / Math.hypot(w, h));
    const dw = w * scale;
    const dh = h * scale;
    ctx.drawImage(
      img,
      (LOGO_TEXTURE_SIZE - dw) / 2,
      (LOGO_TEXTURE_SIZE - dh) / 2,
      dw,
      dh,
    );
    texture.needsUpdate = true;
  };
  img.onerror = onError;
  img.src = url.trim();

  return texture;
};

/**
 * Sphere whose UVs project the texture's centre onto the front (+Z)
 * hemisphere, like a badge. The back maps to the texture's edge, which is
 * plain background, so the logo is never seen mirrored.
 */
export function createBadgeSphere(radius: number): THREE.SphereGeometry {
  const geom = new THREE.SphereGeometry(radius, 40, 28);
  const pos = geom.getAttribute("position");
  const uv = geom.getAttribute("uv");
  for (let i = 0; i < pos.count; i++) {
    const nx = pos.getX(i) / radius;
    const ny = pos.getY(i) / radius;
    const nz = pos.getZ(i) / radius;
    let u = nx;
    let v = ny;
    if (nz < 0) {
      // Push the back onto the outer rim (background only).
      const len = Math.hypot(nx, ny) || 1;
      u = nx / len;
      v = ny / len;
    }
    uv.setXY(i, 0.5 + 0.5 * u, 0.5 + 0.5 * v);
  }
  uv.needsUpdate = true;
  return geom;
}
