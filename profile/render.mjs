import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { buildCardSvg, escXml, renderSampleBadge, shortHash, wrapText } from './lib/svg.mjs';
import { getIconMarkup } from './lib/icons.mjs';
import { textToPixelGrid } from './lib/pixelFont.mjs';
import { loadPhotoGrid } from './lib/photo.mjs';
import { buildSampleData } from './lib/sampleData.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, '..');
const CONFIG_PATH = path.join(__dirname, 'config.json');
const DATA_PATH = path.join(__dirname, 'data', 'github.json');
const CARDS_DIR = path.join(__dirname, 'cards');
const README_PATH = path.join(ROOT_DIR, 'README.md');

const MODES = ['light', 'dark'];

function seededRand(seedInit) {
  let s = seedInit >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function computeStreaks(calendar) {
  const days = [];
  for (let w = 0; w < (calendar.weeks ?? []).length; w++) {
    const week = calendar.weeks[w];
    for (let d = 0; d < (week.contributionDays ?? []).length; d++) {
      const day = week.contributionDays[d];
      days.push({ ...day, w, d });
    }
  }

  let longestLen = 0;
  let longestStart = null;
  let longestEnd = null;
  let longestCoords = [];

  let curRun = [];
  for (const day of days) {
    if (day.contributionCount > 0) {
      curRun.push(day);
      if (curRun.length > longestLen) {
        longestLen = curRun.length;
        longestStart = curRun[0].date;
        longestEnd = curRun[curRun.length - 1].date;
        longestCoords = curRun.map((x) => `${x.w}:${x.d}`);
      }
    } else {
      curRun = [];
    }
  }

  // Current streak: walk backwards from last day (allow today to be 0 if yesterday > 0)
  let currentLen = 0;
  let currentStart = null;
  let currentEnd = null;
  let idx = days.length - 1;
  if (idx >= 0 && days[idx].contributionCount === 0) {
    idx--;
  }
  while (idx >= 0 && days[idx].contributionCount > 0) {
    if (!currentEnd) currentEnd = days[idx].date;
    currentStart = days[idx].date;
    currentLen++;
    idx--;
  }

  const firstDate = days[0]?.date ?? '';
  const lastDate = days[days.length - 1]?.date ?? '';

  return {
    days,
    totalContributions: calendar.totalContributions ?? 0,
    longest: { len: longestLen, start: longestStart, end: longestEnd, coords: new Set(longestCoords) },
    current: { len: currentLen, start: currentStart, end: currentEnd },
    range: { start: firstDate, end: lastDate }
  };
}

function contributionLevel(count, maxCount) {
  if (count <= 0) return 0;
  const ratio = count / Math.max(1, maxCount);
  if (ratio <= 0.25) return 1;
  if (ratio <= 0.5) return 2;
  if (ratio <= 0.75) return 3;
  return 4;
}

async function renderHeader(config, photoData, theme) {
  const width = 1280;
  const height = 420;

  // Left: 54x54 portrait grid using all real RGB pixels
  const sqSize = 5.2;
  const pitch = 6;
  const originX = 48;
  const originY = 48;
  const portraitRects = [];

  for (let y = 0; y < photoData.size; y++) {
    for (let x = 0; x < photoData.size; x++) {
      const fill = photoData.grid[y][x];
      const delayMs = (x + y) * 14;
      portraitRects.push(
        `<rect class="p-sq" x="${originX + x * pitch}" y="${originY + y * pitch}" width="${sqSize}" height="${sqSize}" rx="1.1" fill="${fill}" style="animation-delay:${delayMs}ms"/>`
      );
    }
  }

  // Right: 5x7 pixel name on contribution grid
  const pixel = textToPixelGrid(config.headerName);
  const gridCols = Math.max(51, pixel.cols + 4);
  const gridRows = 11;
  const offsetCol = Math.floor((gridCols - pixel.cols) / 2);
  const offsetRow = 2;
  const cellPitch = 14;
  const cellSize = 11;
  const gridX = 420;
  const gridY = 66;
  const rand = seededRand(42);

  const bgSquares = [];
  const nameSquares = [];
  for (let r = 0; r < gridRows; r++) {
    for (let c = 0; c < gridCols; c++) {
      const pr = r - offsetRow;
      const pc = c - offsetCol;
      const isName =
        pr >= 0 && pr < pixel.rows && pc >= 0 && pc < pixel.cols && pixel.grid[pr][pc];
      const x = gridX + c * cellPitch;
      const y = gridY + r * cellPitch;
      const randLevel = rand() < 0.35 ? (rand() < 0.5 ? 1 : 2) : 0;

      if (isName) {
        const delayMs = c * 24;
        nameSquares.push(
          `<rect class="n-sq" x="${x}" y="${y}" width="${cellSize}" height="${cellSize}" rx="2.5" fill="${theme.squares[4]}" style="--start-fill:${theme.squares[randLevel]};--end-fill:${theme.squares[4]};animation-delay:${delayMs}ms"/>`
        );
      } else {
        bgSquares.push(
          `<rect class="bg-sq" x="${x}" y="${y}" width="${cellSize}" height="${cellSize}" rx="2.5" fill="${theme.squares[randLevel]}" fill-opacity="0.55" style="animation-delay:${(c + r) * 14}ms"/>`
        );
      }
    }
  }

  const gridW = gridCols * cellPitch;
  const gridH = gridRows * cellPitch;

  const roleLines = wrapText(config.role, 68, 2);
  const roleSvg = roleLines
    .map(
      (line, i) =>
        `<text class="meta-text" x="${gridX}" y="${268 + i * 28}" font-size="18" font-weight="700" fill="${theme.text}">${escXml(line)}</text>`
    )
    .join('\n');

  const locY = 268 + roleLines.length * 28 + 16;
  const locationSvg = `
    <g transform="translate(${gridX}, ${locY})"><g class="meta-text">
      <rect x="0" y="-12" width="12" height="12" rx="2.5" fill="${theme.squares[4]}"/>
      <rect x="3.5" y="-8.5" width="5" height="5" rx="1" fill="${theme.card}"/>
      <text x="22" y="-1" font-size="14" font-weight="400" fill="${theme.secondaryText}">${escXml(config.location)}  ·  @${escXml(config.username)}</text>
    </g></g>
  `;

  const extraCss = `
    @keyframes popSq {
      0%, 2% { opacity: 0; transform: scale(0.35); }
      10%, 88% { opacity: 1; transform: scale(1); }
      95%, 100% { opacity: 0; transform: scale(0.35); }
    }
    @keyframes nameLight {
      0%, 5% { fill: var(--start-fill); transform: scale(0.85); opacity: 0.7; }
      14%, 88% { fill: var(--end-fill); transform: scale(1); opacity: 1; }
      95%, 100% { fill: var(--start-fill); transform: scale(0.85); opacity: 0.7; }
    }
    @keyframes sweepLight {
      0%, 22% { transform: translateX(-180px); opacity: 0; }
      28% { opacity: 0.4; }
      52% { transform: translateX(${gridW + 140}px); opacity: 0.4; }
      58%, 100% { transform: translateX(${gridW + 140}px); opacity: 0; }
    }
    @keyframes fadeMeta {
      0%, 6% { opacity: 0; transform: translateY(6px); }
      16%, 88% { opacity: 1; transform: translateY(0); }
      95%, 100% { opacity: 0; transform: translateY(4px); }
    }
    .p-sq {
      transform-box: fill-box;
      transform-origin: center;
      animation: popSq 12s ease-out infinite backwards;
    }
    .bg-sq {
      transform-box: fill-box;
      transform-origin: center;
      animation: popSq 12s ease-out infinite backwards;
    }
    .n-sq {
      transform-box: fill-box;
      transform-origin: center;
      animation: nameLight 12s ease-out infinite backwards;
    }
    .sweep-bar {
      animation: sweepLight 12s ease-in-out infinite;
    }
    .meta-text {
      animation: fadeMeta 12s ease-out infinite backwards;
    }
  `;

  const body = `
    <defs>
      <clipPath id="name-grid-clip">
        <rect x="${gridX}" y="${gridY}" width="${gridW}" height="${gridH}" rx="4"/>
      </clipPath>
      <linearGradient id="sweep-grad" x1="0%" y1="0%" x2="100%" y2="0%">
        <stop offset="0%" stop-color="${theme.card}" stop-opacity="0"/>
        <stop offset="50%" stop-color="#ffffff" stop-opacity="0.75"/>
        <stop offset="100%" stop-color="${theme.card}" stop-opacity="0"/>
      </linearGradient>
    </defs>
    ${portraitRects.join('\n')}
    ${bgSquares.join('\n')}
    ${nameSquares.join('\n')}
    <g clip-path="url(#name-grid-clip)">
      <g transform="skewX(-18)"><rect class="sweep-bar" x="${gridX}" y="${gridY - 10}" width="110" height="${gridH + 20}" fill="url(#sweep-grad)" opacity="0"/></g>
    </g>
    ${roleSvg}
    ${locationSvg}
  `;

  const textUsed = `${config.role} ${config.location} @${config.username} ·`;
  return buildCardSvg({
    width,
    height,
    theme,
    title: `${config.headerName} — Profile Header`,
    textUsed,
    extraCss,
    body
  });
}

async function renderAbout(config, theme) {
  const width = 1280;
  const height = 270;
  const commits = (config.about ?? []).slice(0, 4);
  const startY = 92;
  const rowGap = 42;
  const lineEndY = startY + Math.max(0, commits.length - 1) * rowGap;
  const lineLen = Math.max(10, lineEndY - startY);

  const rowsSvg = [];
  let textUsed = '$ git log --graph --oneline -n 4 (HEAD -> main) ';

  commits.forEach((c, idx) => {
    const y = startY + idx * rowGap;
    const hash = shortHash(`${c.date}:${c.message}`);
    const isHead = idx === 0;
    const delayMs = 200 + idx * 320;
    textUsed += `${hash} ${c.message} ${c.date} `;

    const headBadge = isHead
      ? `<rect x="172" y="${y - 13}" width="118" height="22" rx="4" fill="${theme.squares[0]}" stroke="${theme.squares[4]}" stroke-width="1"/>
         <text x="231" y="${y + 2}" text-anchor="middle" font-size="12" font-weight="700" fill="${theme.squares[4]}">(HEAD -&gt; main)</text>`
      : '';
    const msgX = isHead ? 304 : 172;

    rowsSvg.push(`
      <g class="commit-row" style="animation-delay:${delayMs}ms">
        <rect x="64" y="${y - 6}" width="12" height="12" rx="3" fill="${isHead ? theme.squares[4] : theme.squares[2]}" stroke="${theme.card}" stroke-width="2"/>
        <text x="94" y="${y + 4}" font-size="14" font-weight="700" fill="${theme.squares[4]}">${escXml(hash)}</text>
        ${headBadge}
        <text x="${msgX}" y="${y + 4}" font-size="14" font-weight="400" fill="${theme.text}">${escXml(c.message)}</text>
        <text x="1234" y="${y + 4}" text-anchor="end" font-size="13" font-weight="400" fill="${theme.secondaryText}">${escXml(c.date)}</text>
      </g>
    `);
  });

  const extraCss = `
    @keyframes drawBranch {
      0%, 2% { stroke-dashoffset: ${lineLen}; }
      18%, 88% { stroke-dashoffset: 0; }
      95%, 100% { stroke-dashoffset: ${lineLen}; }
    }
    @keyframes commitIn {
      0%, 3% { opacity: 0; transform: translateX(-8px); }
      12%, 88% { opacity: 1; transform: translateX(0); }
      95%, 100% { opacity: 0; transform: translateX(-8px); }
    }
    .branch-line {
      stroke-dasharray: ${lineLen};
      stroke-dashoffset: 0;
      animation: drawBranch 12s ease-out infinite;
    }
    .commit-row {
      animation: commitIn 12s ease-out infinite backwards;
    }
  `;

  const body = `
    <g transform="translate(46, 26)">
      <rect x="0" y="0" width="10" height="10" rx="2" fill="${theme.squares[4]}"/>
      <rect x="16" y="0" width="10" height="10" rx="2" fill="${theme.squares[2]}"/>
      <rect x="32" y="0" width="10" height="10" rx="2" fill="${theme.squares[1]}"/>
      <text x="56" y="9" font-size="13" font-weight="700" fill="${theme.secondaryText}">$ git log --graph --oneline -n 4</text>
    </g>
    <line x1="46" y1="54" x2="1234" y2="54" stroke="${theme.border}" stroke-width="1"/>
    <line class="branch-line" x1="70" y1="${startY}" x2="70" y2="${lineEndY}" stroke="${theme.squares[3]}" stroke-width="2.5" stroke-linecap="round"/>
    ${rowsSvg.join('\n')}
  `;

  return buildCardSvg({
    width,
    height,
    theme,
    title: 'About — git log',
    textUsed,
    extraCss,
    body
  });
}

async function renderStack(config, theme) {
  const width = 1280;
  const tools = (config.stack ?? []).slice(0, 16);
  const cols = 8;
  const rows = Math.ceil(tools.length / cols);
  const tileSize = 124;
  const gap = 18;
  const totalW = cols * tileSize + (cols - 1) * gap;
  const startX = Math.round((width - totalW) / 2);
  const startY = 66;
  const height = startY + rows * tileSize + Math.max(0, rows - 1) * gap + 30;

  let textUsed = `TECH STACK ${tools.length} tools `;
  const tilesSvg = [];

  tools.forEach((tool, idx) => {
    const r = Math.floor(idx / cols);
    const c = idx % cols;
    const x = startX + c * (tileSize + gap);
    const y = startY + r * (tileSize + gap);
    const delayMs = idx * 85;
    textUsed += tool + ' ';

    const iconMarkup = getIconMarkup(tool, theme.squares[4]);

    tilesSvg.push(`
      <g class="stack-tile" style="animation-delay:${delayMs}ms">
        <rect x="${x}" y="${y}" width="${tileSize}" height="${tileSize}" rx="10" fill="${theme.squares[0]}" fill-opacity="0.55" stroke="${theme.border}" stroke-width="1.2"/>
        <svg x="${x + 42}" y="${y + 26}" width="40" height="40" viewBox="0 0 24 24">
          ${iconMarkup}
        </svg>
        <text x="${x + tileSize / 2}" y="${y + 96}" text-anchor="middle" font-size="12" font-weight="700" fill="${theme.text}">${escXml(tool)}</text>
      </g>
    `);
  });

  const extraCss = `
    @keyframes flipTile {
      0%, 2% { opacity: 0; transform: perspective(600px) rotateY(88deg) scale(0.92); }
      12%, 88% { opacity: 1; transform: perspective(600px) rotateY(0deg) scale(1); }
      95%, 100% { opacity: 0; transform: perspective(600px) rotateY(-88deg) scale(0.92); }
    }
    .stack-tile {
      transform-box: fill-box;
      transform-origin: center;
      animation: flipTile 12s ease-out infinite backwards;
    }
  `;

  const body = `
    <g transform="translate(81, 24)">
      <rect x="0" y="2" width="12" height="12" rx="2.5" fill="${theme.squares[4]}"/>
      <text x="22" y="13" font-size="14" font-weight="700" fill="${theme.text}">TECH STACK</text>
      <text x="${totalW}" y="13" text-anchor="end" font-size="12" font-weight="400" fill="${theme.secondaryText}">${tools.length} tools</text>
    </g>
    ${tilesSvg.join('\n')}
  `;

  return buildCardSvg({
    width,
    height,
    theme,
    title: 'Tech Stack',
    textUsed,
    extraCss,
    body
  });
}

async function renderStats(data, theme) {
  const width = 630;
  const height = 340;
  const items = [
    { label: 'Commits', value: data.stats.commits },
    { label: 'PRs', value: data.stats.prs },
    { label: 'Issues', value: data.stats.issues },
    { label: 'Stars', value: data.stats.stars },
    { label: 'Repos', value: data.stats.repos }
  ];

  const maxBlocks = 12;
  const blockW = 58;
  const blockH = 12;
  const blockGap = 4;
  const colGap = 54;
  const startX = 62;
  const baseY = 282;

  let textUsed = 'GITHUB STATS ';
  const towersSvg = [];

  items.forEach((item, colIdx) => {
    const val = Math.max(0, Number(item.value) || 0);
    const blocks = val <= 0 ? 1 : Math.min(maxBlocks, Math.max(1, Math.round(Math.log10(val + 1) * 3.2)));
    const x = startX + colIdx * (blockW + colGap);
    textUsed += `${item.label} ${val} `;

    for (let b = 0; b < blocks; b++) {
      const y = baseY - (b + 1) * (blockH + blockGap);
      const shadeIdx = Math.min(4, Math.max(1, Math.ceil(((b + 1) / maxBlocks) * 4)));
      const delayMs = colIdx * 120 + b * 65;
      towersSvg.push(
        `<rect class="drop-block" x="${x}" y="${y}" width="${blockW}" height="${blockH}" rx="3" fill="${theme.squares[shadeIdx]}" style="animation-delay:${delayMs}ms"/>`
      );
    }

    const topY = baseY - blocks * (blockH + blockGap) - 12;
    const numDelay = colIdx * 120 + blocks * 65 + 80;
    towersSvg.push(
      `<text class="tower-num" x="${x + blockW / 2}" y="${topY}" text-anchor="middle" font-size="16" font-weight="700" fill="${theme.text}" style="animation-delay:${numDelay}ms">${val}</text>`
    );
    towersSvg.push(
      `<text x="${x + blockW / 2}" y="${baseY + 24}" text-anchor="middle" font-size="12" font-weight="400" fill="${theme.secondaryText}">${escXml(item.label)}</text>`
    );
  });

  let sampleSvg = '';
  if (data.isSample) {
    const badge = renderSampleBadge(width - 28, 22, theme);
    sampleSvg = badge.svg;
    textUsed += badge.text + ' ';
  }

  const extraCss = `
    @keyframes dropBlock {
      0%, 2% { opacity: 0; transform: translateY(-24px); }
      10%, 88% { opacity: 1; transform: translateY(0); }
      95%, 100% { opacity: 0; transform: translateY(8px); }
    }
    @keyframes popNum {
      0%, 4% { opacity: 0; transform: translateY(-8px); }
      14%, 88% { opacity: 1; transform: translateY(0); }
      95%, 100% { opacity: 0; }
    }
    .drop-block {
      animation: dropBlock 11s cubic-bezier(0.2, 0.8, 0.2, 1) infinite backwards;
    }
    .tower-num {
      animation: popNum 11s ease-out infinite backwards;
    }
  `;

  const body = `
    <g transform="translate(32, 24)">
      <rect x="0" y="2" width="12" height="12" rx="2.5" fill="${theme.squares[4]}"/>
      <text x="22" y="13" font-size="14" font-weight="700" fill="${theme.text}">GITHUB STATS</text>
    </g>
    ${sampleSvg}
    <line x1="32" y1="${baseY + 4}" x2="${width - 32}" y2="${baseY + 4}" stroke="${theme.border}" stroke-width="1"/>
    ${towersSvg.join('\n')}
  `;

  return buildCardSvg({
    width,
    height,
    theme,
    title: 'GitHub Stats',
    textUsed,
    extraCss,
    body
  });
}

async function renderLanguages(data, theme) {
  const width = 630;
  const height = 340;
  const rawLangs = (data.languages ?? []).slice(0, 4);
  const topSum = rawLangs.reduce((s, l) => s + l.percent, 0);
  const langs = rawLangs.map((l) => ({ ...l }));
  if (topSum < 99.5 && langs.length > 0) {
    langs.push({ name: 'Other', percent: Math.max(0, 100 - topSum) });
  }

  // Allocate exactly 100 squares by largest remainder
  const rawCounts = langs.map((l) => (l.percent / Math.max(1, langs.reduce((s, x) => s + x.percent, 0))) * 100);
  const counts = rawCounts.map((v) => Math.floor(v));
  let remainder = 100 - counts.reduce((s, v) => s + v, 0);
  const order = rawCounts
    .map((v, i) => ({ i, frac: v - Math.floor(v) }))
    .sort((a, b) => b.frac - a.frac);
  for (let k = 0; k < remainder; k++) {
    counts[order[k % order.length].i]++;
  }

  const palette = [
    theme.squares[4],
    theme.squares[3],
    theme.squares[2],
    theme.squares[1],
    theme.secondaryText
  ];

  const cells = [];
  counts.forEach((cnt, langIdx) => {
    for (let k = 0; k < cnt; k++) {
      cells.push(palette[langIdx % palette.length]);
    }
  });
  while (cells.length < 100) cells.push(theme.squares[0]);

  const sq = 18;
  const gap = 4;
  const gx = 42;
  const gy = 76;
  const gridRects = [];

  for (let i = 0; i < 100; i++) {
    const r = Math.floor(i / 10);
    const c = i % 10;
    const delayMs = i * 16;
    gridRects.push(
      `<rect class="lang-sq" x="${gx + c * (sq + gap)}" y="${gy + r * (sq + gap)}" width="${sq}" height="${sq}" rx="3" fill="${cells[i]}" style="animation-delay:${delayMs}ms"/>`
    );
  }

  let textUsed = 'LANGUAGES 1 square = 1% ';
  const legendSvg = langs
    .map((lang, i) => {
      const y = 94 + i * 42;
      const pct = counts[i];
      textUsed += `${lang.name} ${pct}% `;
      return `
        <g class="legend-row" style="animation-delay:${200 + i * 150}ms">
          <rect x="308" y="${y - 12}" width="14" height="14" rx="3" fill="${palette[i % palette.length]}"/>
          <text x="334" y="${y}" font-size="14" font-weight="700" fill="${theme.text}">${escXml(lang.name)}</text>
          <text x="584" y="${y}" text-anchor="end" font-size="14" font-weight="400" fill="${theme.secondaryText}">${pct}%</text>
        </g>
      `;
    })
    .join('\n');

  let sampleSvg = '';
  if (data.isSample) {
    const badge = renderSampleBadge(width - 28, 22, theme);
    sampleSvg = badge.svg;
    textUsed += badge.text + ' ';
  }

  const extraCss = `
    @keyframes fillSq {
      0%, 2% { opacity: 0; transform: scale(0.3); }
      10%, 88% { opacity: 1; transform: scale(1); }
      95%, 100% { opacity: 0; transform: scale(0.3); }
    }
    @keyframes fadeRow {
      0%, 4% { opacity: 0; transform: translateX(8px); }
      14%, 88% { opacity: 1; transform: translateX(0); }
      95%, 100% { opacity: 0; }
    }
    .lang-sq {
      transform-box: fill-box;
      transform-origin: center;
      animation: fillSq 11s ease-out infinite backwards;
    }
    .legend-row {
      animation: fadeRow 11s ease-out infinite backwards;
    }
  `;

  const body = `
    <g transform="translate(32, 24)">
      <rect x="0" y="2" width="12" height="12" rx="2.5" fill="${theme.squares[4]}"/>
      <text x="22" y="13" font-size="14" font-weight="700" fill="${theme.text}">LANGUAGES</text>
    </g>
    ${sampleSvg}
    ${gridRects.join('\n')}
    ${legendSvg}
    <text x="308" y="302" font-size="11" font-weight="400" fill="${theme.secondaryText}">1 square = 1% of codebase</text>
  `;

  return buildCardSvg({
    width,
    height,
    theme,
    title: 'Languages',
    textUsed,
    extraCss,
    body
  });
}

async function renderStreak(data, mode, theme) {
  const width = 1280;
  const height = 320;
  const greenSquares =
    mode === 'light'
      ? ['#EDE5DF', '#9BE9A8', '#40C463', '#30A14E', '#216E39']
      : ['#1E1415', '#0E4429', '#006D32', '#26A641', '#39D353'];
  const streakInfo = computeStreaks(data.calendar);
  const maxCount = Math.max(1, ...streakInfo.days.map((d) => d.contributionCount));

  // Keep at most 53 columns so the grid never runs into the stat panels.
  const weeks = (data.calendar.weeks ?? []).slice(-53);
  const weekOffset = (data.calendar.weeks ?? []).length - weeks.length;
  const sq = 12;
  const gap = 3;
  const gx = 42;
  const gy = 86;

  const dayRects = [];
  const streakHighlightRects = [];
  let streakStep = 0;

  weeks.forEach((week, w) => {
    (week.contributionDays ?? []).forEach((day, d) => {
      // GitHub's first week is usually partial, so position by the real weekday (0 = Sunday), not the array index.
      const row = Number.isInteger(day.weekday) ? day.weekday : d;
      const x = gx + w * (sq + gap);
      const y = gy + row * (sq + gap);
      const lvl = contributionLevel(day.contributionCount, maxCount);
      const isStreak = streakInfo.longest.coords.has(`${w + weekOffset}:${d}`);
      const baseDelay = w * 16 + d * 12;

      dayRects.push(
        `<rect class="cal-sq" x="${x}" y="${y}" width="${sq}" height="${sq}" rx="2.5" fill="${greenSquares[lvl]}" style="animation-delay:${baseDelay}ms"/>`
      );

      if (isStreak) {
        const sDelay = 1100 + streakStep * 45;
        streakStep++;
        streakHighlightRects.push(
          `<rect class="streak-sq" x="${x}" y="${y}" width="${sq}" height="${sq}" rx="2.5" fill="${greenSquares[4]}" stroke="${theme.text}" stroke-width="1" style="animation-delay:${sDelay}ms"/>`
        );
      }
    });
  });

  const statsX = 876;
  const panels = [
    {
      title: 'TOTAL CONTRIBUTIONS',
      value: String(streakInfo.totalContributions),
      dates: `${streakInfo.range.start} → ${streakInfo.range.end}`
    },
    {
      title: 'CURRENT STREAK',
      value: `${streakInfo.current.len} ${streakInfo.current.len === 1 ? "day" : "days"}`,
      dates: streakInfo.current.start
        ? `${streakInfo.current.start} → ${streakInfo.current.end}`
        : 'No active streak'
    },
    {
      title: 'LONGEST STREAK',
      value: `${streakInfo.longest.len} ${streakInfo.longest.len === 1 ? "day" : "days"}`,
      dates: streakInfo.longest.start
        ? `${streakInfo.longest.start} → ${streakInfo.longest.end}`
        : 'No streak yet'
    }
  ];

  let textUsed = 'CONTRIBUTION STREAK ';
  const panelsSvg = panels
    .map((p, i) => {
      const py = 74 + i * 74;
      textUsed += `${p.title} ${p.value} ${p.dates} `;
      return `
        <g class="stat-panel" style="animation-delay:${300 + i * 180}ms">
          <rect x="${statsX}" y="${py}" width="362" height="62" rx="8" fill="${theme.squares[0]}" fill-opacity="0.45" stroke="${theme.border}" stroke-width="1"/>
          <text x="${statsX + 16}" y="${py + 22}" font-size="11" font-weight="700" fill="${theme.secondaryText}">${escXml(p.title)}</text>
          <text x="${statsX + 16}" y="${py + 46}" font-size="18" font-weight="700" fill="${theme.text}">${escXml(p.value)}</text>
          <text x="${statsX + 346}" y="${py + 45}" text-anchor="end" font-size="11" font-weight="400" fill="${theme.secondaryText}">${escXml(p.dates)}</text>
        </g>
      `;
    })
    .join('\n');

  let sampleSvg = '';
  if (data.isSample) {
    const badge = renderSampleBadge(width - 42, 22, theme);
    sampleSvg = badge.svg;
    textUsed += badge.text + ' ';
  }

  const extraCss = `
    @keyframes calPop {
      0%, 2% { opacity: 0; transform: scale(0.4); }
      10%, 88% { opacity: 1; transform: scale(1); }
      95%, 100% { opacity: 0; transform: scale(0.4); }
    }
    @keyframes streakLit {
      0%, 2% { opacity: 0; transform: scale(0.6); }
      10%, 88% { opacity: 1; transform: scale(1.06); }
      95%, 100% { opacity: 0; transform: scale(0.6); }
    }
    @keyframes panelIn {
      0%, 4% { opacity: 0; transform: translateX(10px); }
      14%, 88% { opacity: 1; transform: translateX(0); }
      95%, 100% { opacity: 0; }
    }
    .cal-sq {
      transform-box: fill-box;
      transform-origin: center;
      animation: calPop 13s ease-out infinite backwards;
    }
    .streak-sq {
      transform-box: fill-box;
      transform-origin: center;
      animation: streakLit 13s ease-out infinite backwards;
    }
    .stat-panel {
      animation: panelIn 13s ease-out infinite backwards;
    }
  `;

  const body = `
    <g transform="translate(42, 24)">
      <rect x="0" y="2" width="12" height="12" rx="2.5" fill="${greenSquares[4]}"/>
      <text x="22" y="13" font-size="14" font-weight="700" fill="${theme.text}">CONTRIBUTION STREAK</text>
    </g>
    ${sampleSvg}
    ${dayRects.join('\n')}
    ${streakHighlightRects.join('\n')}
    <g transform="translate(42, 250)">
      <text x="0" y="12" font-size="11" font-weight="400" fill="${theme.secondaryText}">Less</text>
      ${greenSquares
        .map(
          (col, idx) =>
            `<rect x="${38 + idx * 16}" y="1" width="12" height="12" rx="2.5" fill="${col}"/>`
        )
        .join('')}
      <text x="124" y="12" font-size="11" font-weight="400" fill="${theme.secondaryText}">More</text>
    </g>
    ${panelsSvg}
  `;

  return buildCardSvg({
    width,
    height,
    theme,
    title: 'Contribution Streak',
    textUsed,
    extraCss,
    body
  });
}

async function renderProjectsHeading(config, theme) {
  const width = 1280;
  const height = 74;
  const count = (config.projects ?? []).length;
  const textUsed = `PROJECTS ${count} featured repositories`;

  const extraCss = `
    @keyframes sqPulse {
      0%, 2% { opacity: 0; transform: scale(0.4); }
      10%, 88% { opacity: 1; transform: scale(1); }
      95%, 100% { opacity: 0; transform: scale(0.4); }
    }
    .h-sq {
      transform-box: fill-box;
      transform-origin: center;
      animation: sqPulse 12s ease-out infinite backwards;
    }
  `;

  const body = `
    <g transform="translate(42, 25)">
      <rect class="h-sq" x="0" y="0" width="10" height="10" rx="2" fill="${theme.squares[4]}" style="animation-delay:0ms"/>
      <rect class="h-sq" x="13" y="0" width="10" height="10" rx="2" fill="${theme.squares[2]}" style="animation-delay:80ms"/>
      <rect class="h-sq" x="0" y="13" width="10" height="10" rx="2" fill="${theme.squares[3]}" style="animation-delay:160ms"/>
      <rect class="h-sq" x="13" y="13" width="10" height="10" rx="2" fill="${theme.squares[1]}" style="animation-delay:240ms"/>
      <text x="38" y="18" font-size="16" font-weight="700" fill="${theme.text}">PROJECTS</text>
      <text x="1196" y="17" text-anchor="end" font-size="12" font-weight="400" fill="${theme.secondaryText}">${count} featured repositories</text>
    </g>
  `;

  return buildCardSvg({
    width,
    height,
    theme,
    title: 'Projects Heading',
    textUsed,
    extraCss,
    body
  });
}

async function renderProjectCard(project, index, theme) {
  const width = 630;
  const height = 210;
  const descLines = wrapText(project.description, 56, 2);
  const tags = (project.tags ?? []).slice(0, 3);

  let textUsed = `${project.name} ${descLines.join(' ')} ${project.language} ${tags.join(' ')} ↗ `;

  let tagX = 596;
  const tagItems = [];
  for (let i = tags.length - 1; i >= 0; i--) {
    const tag = tags[i];
    const pillW = Math.max(54, tag.length * 8 + 20);
    tagX -= pillW;
    tagItems.unshift(`
      <g class="p-el" style="animation-delay:${360 + i * 90}ms">
        <rect x="${tagX}" y="152" width="${pillW}" height="24" rx="5" fill="${theme.squares[0]}" stroke="${theme.border}" stroke-width="1"/>
        <text x="${tagX + pillW / 2}" y="168" text-anchor="middle" font-size="11" font-weight="400" fill="${theme.secondaryText}">${escXml(tag)}</text>
      </g>
    `);
    tagX -= 8;
  }

  const extraCss = `
    @keyframes elIn {
      0%, 2% { opacity: 0; transform: translateY(6px); }
      12%, 88% { opacity: 1; transform: translateY(0); }
      95%, 100% { opacity: 0; transform: translateY(4px); }
    }
    .p-el {
      animation: elIn 12s ease-out infinite backwards;
    }
  `;

  const body = `
    <g transform="translate(32, 30)"><g class="p-el" style="animation-delay:${index * 80}ms">
      <rect x="0" y="0" width="14" height="14" rx="3" fill="${theme.squares[4]}"/>
      <rect x="4" y="4" width="6" height="6" rx="1" fill="${theme.card}"/>
      <text x="26" y="13" font-size="18" font-weight="700" fill="${theme.text}">${escXml(project.name)}</text>
      <text x="564" y="13" text-anchor="end" font-size="14" font-weight="700" fill="${theme.squares[4]}">↗</text>
    </g></g>
    ${descLines
      .map(
        (line, i) =>
          `<text class="p-el" style="animation-delay:${140 + i * 70}ms" x="32" y="${82 + i * 24}" font-size="13" font-weight="400" fill="${theme.secondaryText}">${escXml(line)}</text>`
      )
      .join('\n')}
    <g transform="translate(32, 157)"><g class="p-el" style="animation-delay:280ms">
      <rect x="0" y="0" width="12" height="12" rx="3" fill="${theme.squares[4]}"/>
      <text x="20" y="11" font-size="13" font-weight="700" fill="${theme.text}">${escXml(project.language)}</text>
    </g></g>
    ${tagItems.join('\n')}
  `;

  return buildCardSvg({
    width,
    height,
    theme,
    title: `Project: ${project.name}`,
    textUsed,
    extraCss,
    body
  });
}

async function renderLinkCard(link, index, theme) {
  const width = 300;
  const height = 88;
  const iconMarkup = getIconMarkup(link.icon || link.label, theme.squares[4]);
  const textUsed = link.label;

  const extraCss = `
    @keyframes sqBlink {
      0%, 2% { opacity: 0; transform: scale(0.4); }
      12%, 88% { opacity: 1; transform: scale(1); }
      95%, 100% { opacity: 0; transform: scale(0.4); }
    }
    .l-sq {
      transform-box: fill-box;
      transform-origin: center;
      animation: sqBlink 11s ease-out infinite backwards;
    }
  `;

  const body = `
    <svg x="26" y="30" width="28" height="28" viewBox="0 0 24 24">
      ${iconMarkup}
    </svg>
    <text x="68" y="50" font-size="16" font-weight="700" fill="${theme.text}">${escXml(link.label)}</text>
    <g transform="translate(250, 32)">
      <rect class="l-sq" x="0" y="0" width="10" height="10" rx="2" fill="${theme.squares[1]}" style="animation-delay:${index * 100}ms"/>
      <rect class="l-sq" x="13" y="0" width="10" height="10" rx="2" fill="${theme.squares[3]}" style="animation-delay:${index * 100 + 80}ms"/>
      <rect class="l-sq" x="0" y="13" width="10" height="10" rx="2" fill="${theme.squares[2]}" style="animation-delay:${index * 100 + 160}ms"/>
      <rect class="l-sq" x="13" y="13" width="10" height="10" rx="2" fill="${theme.squares[4]}" style="animation-delay:${index * 100 + 240}ms"/>
    </g>
  `;

  return buildCardSvg({
    width,
    height,
    theme,
    title: `Link: ${link.label}`,
    textUsed,
    extraCss,
    body
  });
}

async function renderFooter(theme) {
  const width = 1280;
  const height = 110;
  const leftText = '$ git push origin main';
  const rightText = 'Everything up-to-date';
  const textUsed = `${leftText} ${rightText}`;

  const barCount = 26;
  const sq = 14;
  const gap = 5;
  const barStartX = 400;
  const barY = 48;
  const barRects = [];

  for (let i = 0; i < barCount; i++) {
    const shade = theme.squares[Math.min(4, Math.max(1, Math.ceil(((i + 1) / barCount) * 4)))];
    const delayMs = 200 + i * 60;
    barRects.push(
      `<rect x="${barStartX + i * (sq + gap)}" y="${barY}" width="${sq}" height="${sq}" rx="3" fill="${theme.squares[0]}"/>`
    );
    barRects.push(
      `<rect class="bar-fill" x="${barStartX + i * (sq + gap)}" y="${barY}" width="${sq}" height="${sq}" rx="3" fill="${shade}" style="animation-delay:${delayMs}ms"/>`
    );
  }

  const extraCss = `
    @keyframes barSq {
      0%, 2% { opacity: 0; transform: scale(0.4); }
      10%, 88% { opacity: 1; transform: scale(1); }
      95%, 100% { opacity: 0; transform: scale(0.4); }
    }
    @keyframes doneText {
      0%, 16% { opacity: 0; transform: translateX(-6px); }
      24%, 88% { opacity: 1; transform: translateX(0); }
      95%, 100% { opacity: 0; }
    }
    .bar-fill {
      transform-box: fill-box;
      transform-origin: center;
      animation: barSq 12s ease-out infinite backwards;
    }
    .done-msg {
      animation: doneText 12s ease-out infinite backwards;
    }
  `;

  const body = `
    <text x="42" y="60" font-size="15" font-weight="700" fill="${theme.text}">${escXml(leftText)}</text>
    ${barRects.join('\n')}
    <text class="done-msg" x="1238" y="60" text-anchor="end" font-size="15" font-weight="700" fill="${theme.squares[4]}">${escXml(rightText)}</text>
  `;

  return buildCardSvg({
    width,
    height,
    theme,
    title: 'Footer — git push origin main',
    textUsed,
    extraCss,
    body
  });
}

function pictureTag(name, alt, widthAttr) {
  return `<picture>
    <source media="(prefers-color-scheme: dark)" srcset="profile/cards/${name}-dark.svg" />
    <source media="(prefers-color-scheme: light)" srcset="profile/cards/${name}-light.svg" />
    <img alt="${escXml(alt)}" src="profile/cards/${name}-light.svg" width="${widthAttr}" />
  </picture>`;
}

function buildReadme(config) {
  const projects = (config.projects ?? []).slice(0, 4);
  const links = (config.links ?? []).slice(0, 4);

  const projectPairs = [];
  for (let i = 0; i < projects.length; i += 2) {
    const p1 = projects[i];
    const p2 = projects[i + 1];
    let row = `<p align="center">\n  <a href="${escXml(p1.url)}">${pictureTag(`project-${i + 1}`, `${p1.name} — ${p1.description}`, '49%')}</a>`;
    if (p2) {
      row += `\n  <a href="${escXml(p2.url)}">${pictureTag(`project-${i + 2}`, `${p2.name} — ${p2.description}`, '49%')}</a>`;
    }
    row += `\n</p>`;
    projectPairs.push(row);
  }

  const linksRow = `<p align="center">\n${links
    .map(
      (l, i) =>
        `  <a href="${escXml(l.url)}">${pictureTag(`link-${i + 1}`, `${l.label} profile link`, '23%')}</a>`
    )
    .join('\n')}\n</p>`;

  return `<p align="center">
  ${pictureTag('header', `${config.headerName} — ${config.role}`, '100%')}
</p>

<p align="center">
  ${pictureTag('about', `About ${config.headerName} as git log`, '100%')}
</p>

<p align="center">
  ${pictureTag('stack', `Tech stack: ${(config.stack ?? []).join(', ')}`, '100%')}
</p>

<p align="center">
  ${pictureTag('stats', `GitHub stats for @${config.username}`, '49%')}
  ${pictureTag('languages', `Top languages for @${config.username}`, '49%')}
</p>

<p align="center">
  ${pictureTag('streak', `Contribution streak for @${config.username}`, '100%')}
</p>

<p align="center">
  ${pictureTag('projects-heading', 'Featured Projects', '100%')}
</p>

${projectPairs.join('\n\n')}

${linksRow}

<p align="center">
  ${pictureTag('footer', 'git push origin main — Everything up-to-date', '100%')}
</p>
`;
}

async function main() {
  const config = JSON.parse(await fs.readFile(CONFIG_PATH, 'utf8'));

  let data;
  try {
    const raw = await fs.readFile(DATA_PATH, 'utf8');
    data = { ...JSON.parse(raw), isSample: false };
    console.log(`Loaded fetched GitHub data from ${path.relative(ROOT_DIR, DATA_PATH)}`);
  } catch {
    data = buildSampleData(config.username);
    console.log('No profile/data/github.json found — using sample data (labeled on cards).');
  }

  const photoData = await loadPhotoGrid(config.photo, ROOT_DIR);
  if (!photoData.hasPhoto) {
    console.log(`No photo found at "${config.photo}" — using generated fallback portrait.`);
  }

  await fs.mkdir(CARDS_DIR, { recursive: true });

  const writeCard = async (name, svg) => {
    const outPath = path.join(CARDS_DIR, `${name}.svg`);
    await fs.writeFile(outPath, svg, 'utf8');
  };

  for (const mode of MODES) {
    const theme = config.colors[mode];
    await writeCard(`header-${mode}`, await renderHeader(config, photoData, theme));
    await writeCard(`about-${mode}`, await renderAbout(config, theme));
    await writeCard(`stack-${mode}`, await renderStack(config, theme));
    await writeCard(`stats-${mode}`, await renderStats(data, theme));
    await writeCard(`languages-${mode}`, await renderLanguages(data, theme));
    await writeCard(`streak-${mode}`, await renderStreak(data, mode, theme));
    await writeCard(`projects-heading-${mode}`, await renderProjectsHeading(config, theme));

    const projects = (config.projects ?? []).slice(0, 4);
    for (let i = 0; i < projects.length; i++) {
      await writeCard(`project-${i + 1}-${mode}`, await renderProjectCard(projects[i], i, theme));
    }

    const links = (config.links ?? []).slice(0, 4);
    for (let i = 0; i < links.length; i++) {
      await writeCard(`link-${i + 1}-${mode}`, await renderLinkCard(links[i], i, theme));
    }

    await writeCard(`footer-${mode}`, await renderFooter(theme));
  }

  const readme = buildReadme(config);
  await fs.writeFile(README_PATH, readme, 'utf8');
  console.log(`Rendered SVG cards into ${path.relative(ROOT_DIR, CARDS_DIR)}/ and wrote README.md`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
