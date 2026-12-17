import crypto from 'node:crypto';
import { buildSubsetFontCss } from './font.mjs';

export function escXml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

export function shortHash(input) {
  return crypto.createHash('sha256').update(String(input)).digest('hex').slice(0, 7);
}

export function wrapText(text, maxChars, maxLines = 2) {
  const words = String(text ?? '').trim().split(/\s+/);
  const lines = [];
  let current = '';

  for (const word of words) {
    if (!current) {
      current = word;
    } else if (current.length + 1 + word.length <= maxChars) {
      current += ' ' + word;
    } else {
      lines.push(current);
      current = word;
      if (lines.length === maxLines) {
        current = '';
        break;
      }
    }
  }

  if (current && lines.length < maxLines) {
    lines.push(current);
  }

  // If there are remaining words not included, append ellipsis to last line
  const usedWords = lines.join(' ').split(/\s+/).length;
  if (usedWords < words.length && lines.length > 0) {
    let last = lines[lines.length - 1];
    if (last.length > maxChars - 3) {
      last = last.slice(0, Math.max(0, maxChars - 3));
    }
    lines[lines.length - 1] = last.replace(/[.,;:\s]+$/, '') + '...';
  }

  return lines;
}

export function renderSampleBadge(x, y, theme) {
  const label = 'Sample data';
  const w = 96;
  const h = 22;
  return {
    text: label,
    svg: `<g transform="translate(${x - w}, ${y})">
      <rect x="0" y="0" width="${w}" height="${h}" rx="4" fill="${theme.squares[0]}" stroke="${theme.border}" stroke-width="1"/>
      <text x="${w / 2}" y="15" text-anchor="middle" font-size="11" font-weight="400" fill="${theme.secondaryText}">${escXml(label)}</text>
    </g>`
  };
}

/**
 * Wrap card content into a standalone, GitHub-safe animated SVG with subsetted JetBrains Mono.
 */
export async function buildCardSvg({
  width,
  height,
  theme,
  title,
  textUsed,
  extraCss = '',
  body,
  includeBold = true,
  radius = 12
}) {
  const fontCss = await buildSubsetFontCss(textUsed, { includeBold });

  const baseCss = `
${fontCss}
* {
  box-sizing: border-box;
}
text {
  font-family: 'JetBrains Mono', monospace;
}
${extraCss}
@media (prefers-reduced-motion: reduce) {
  *, *::before, *::after {
    animation: none !important;
    transition: none !important;
    opacity: 1 !important;
    transform: none !important;
    stroke-dashoffset: 0 !important;
  }
}
`;

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img" aria-label="${escXml(title)}">
  <title>${escXml(title)}</title>
  <style><![CDATA[
${baseCss}
  ]]></style>
  <rect x="1" y="1" width="${width - 2}" height="${height - 2}" rx="${radius}" fill="${theme.card}" stroke="${theme.border}" stroke-width="1.5"/>
  ${body}
</svg>
`;
}
