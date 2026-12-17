import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';

function rgbToHex(r, g, b) {
  return (
    '#' +
    [r, g, b]
      .map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0'))
      .join('')
  );
}

function createFallbackPortraitSvg() {
  return Buffer.from(`
    <svg xmlns="http://www.w3.org/2000/svg" width="160" height="160" viewBox="0 0 160 160">
      <rect width="160" height="160" fill="#2d3b2d"/>
      <ellipse cx="80" cy="64" rx="34" ry="40" fill="#202020"/>
      <ellipse cx="80" cy="70" rx="26" ry="31" fill="#d9a585"/>
      <path d="M46 62 C46 32, 114 32, 114 62 C104 48, 56 48, 46 62 Z" fill="#181818"/>
      <ellipse cx="69" cy="68" rx="3.5" ry="2.8" fill="#181818"/>
      <ellipse cx="91" cy="68" rx="3.5" ry="2.8" fill="#181818"/>
      <path d="M80 71 L78 80 L83 80" stroke="#9b6f54" stroke-width="2" fill="none"/>
      <path d="M71 87 Q80 93 89 87" stroke="#6b3e2e" stroke-width="2.5" fill="none" stroke-linecap="round"/>
      <path d="M26 160 C28 118, 52 108, 80 108 C108 108, 132 118, 134 160 Z" fill="#2b2b2b"/>
    </svg>
  `);
}

/**
 * Reads the user's photo with sharp, smart-crops and sharpens to 54x54,
 * and returns a 54x54 array of real RGB hex colors for every pixel.
 */
export async function loadPhotoGrid(photoPath, rootDir) {
  const size = 54;
  const resolved = photoPath ? path.resolve(rootDir, photoPath) : '';
  const hasPhoto = resolved && fs.existsSync(resolved);

  const input = hasPhoto ? resolved : createFallbackPortraitSvg();
  const { data } = await sharp(input)
    .resize(size, size, { fit: 'cover', position: 'attention', kernel: 'lanczos3' })
    .sharpen({ sigma: 0.8 })
    .modulate({ saturation: 1.12 })
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });

  const grid = Array.from({ length: size }, (_, y) =>
    Array.from({ length: size }, (__, x) => {
      const o = (y * size + x) * 3;
      return rgbToHex(data[o], data[o + 1], data[o + 2]);
    })
  );

  return { size, grid, hasPhoto };
}
