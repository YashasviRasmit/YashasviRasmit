import fs from 'node:fs/promises';
import path from 'node:path';
import { createRequire } from 'node:module';
import subsetFont from 'subset-font';

const require = createRequire(import.meta.url);
const pkgDir = path.dirname(require.resolve('@fontsource/jetbrains-mono/package.json'));

let regularBufferPromise;
let boldBufferPromise;

function getRegularFont() {
  if (!regularBufferPromise) {
    regularBufferPromise = fs.readFile(
      path.join(pkgDir, 'files', 'jetbrains-mono-latin-400-normal.woff2')
    );
  }
  return regularBufferPromise;
}

function getBoldFont() {
  if (!boldBufferPromise) {
    boldBufferPromise = fs.readFile(
      path.join(pkgDir, 'files', 'jetbrains-mono-latin-700-normal.woff2')
    );
  }
  return boldBufferPromise;
}

/**
 * Subset JetBrains Mono (400 and 700) to only the characters used in a card
 * and return CSS @font-face rules with inline base64 woff2 data URIs.
 */
export async function buildSubsetFontCss(text, { includeBold = true } = {}) {
  const uniqueChars = Array.from(new Set(text + ' ')).join('');
  const regularBuf = await getRegularFont();
  const regularSub = await subsetFont(regularBuf, uniqueChars, { targetFormat: 'woff2' });
  const regularB64 = regularSub.toString('base64');

  let css = `@font-face {
  font-family: 'JetBrains Mono';
  font-style: normal;
  font-weight: 400;
  src: url('data:font/woff2;base64,${regularB64}') format('woff2');
}`;

  if (includeBold) {
    const boldBuf = await getBoldFont();
    const boldSub = await subsetFont(boldBuf, uniqueChars, { targetFormat: 'woff2' });
    const boldB64 = boldSub.toString('base64');
    css += `
@font-face {
  font-family: 'JetBrains Mono';
  font-style: normal;
  font-weight: 700;
  src: url('data:font/woff2;base64,${boldB64}') format('woff2');
}`;
  }

  return css;
}
