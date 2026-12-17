import * as simpleIcons from 'simple-icons';

const SLUG_OVERRIDES = {
  'node.js': 'nodedotjs',
  nodejs: 'nodedotjs',
  'next.js': 'nextdotjs',
  nextjs: 'nextdotjs',
  'tailwind css': 'tailwindcss',
  tailwindcss: 'tailwindcss',
  'c++': 'cplusplus',
  java: 'openjdk',
  'c#': 'csharp',
  '.net': 'dotnet',
  'vs code': 'visualstudiocode',
  vscode: 'visualstudiocode',
  'html/css': 'html5',
  postgres: 'postgresql',
  postgresql: 'postgresql',
  express: 'express',
  fastapi: 'fastapi',
  langchain: 'langchain',
  mongodb: 'mongodb',
  sqlite: 'sqlite',
  mysql: 'mysql',
  python: 'python',
  javascript: 'javascript',
  typescript: 'typescript',
  react: 'react',
  vite: 'vite',
  git: 'git',
  github: 'github',
  vercel: 'vercel',
  instagram: 'instagram',
  linkedin: 'linkedin',
  docker: 'docker',
  linux: 'linux',
  redis: 'redis',
  graphql: 'graphql'
};

const LINE_ICONS = {
  email: '<rect x="2" y="4" width="20" height="16" rx="2" fill="none" stroke="currentColor" stroke-width="2"/><path d="m2 7 10 6 10-6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>',
  linkedin: '<rect x="3" y="3" width="18" height="18" rx="3" fill="none" stroke="currentColor" stroke-width="2"/><path d="M8 11v5M8 8v.5M12 16v-5m0 2a2.5 2.5 0 0 1 5 0v3" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>',
  portfolio: '<circle cx="12" cy="12" r="10" fill="none" stroke="currentColor" stroke-width="2"/><path d="M2 12h20M12 2a15 15 0 0 1 0 20M12 2a15 15 0 0 0 0 20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>',
  code: '<path d="m8 7-5 5 5 5M16 7l5 5-5 5M14 4l-4 16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>'
};

const bySlug = new Map();
for (const icon of Object.values(simpleIcons)) {
  if (icon && typeof icon === 'object' && icon.slug && icon.path) {
    bySlug.set(icon.slug.toLowerCase(), icon);
  }
}

/**
 * Resolve an icon from simple-icons or fall back to a clean 24x24 line icon.
 * Returns { viewBox: '0 0 24 24', content: string } where fill/stroke uses `color`.
 */
export function getIconMarkup(name, color) {
  const key = String(name ?? '').trim().toLowerCase();
  const slug = SLUG_OVERRIDES[key] ?? key.replace(/[^a-z0-9]/g, '');

  const si = bySlug.get(slug);
  if (si) {
    return `<path d="${si.path}" fill="${color}"/>`;
  }

  if (LINE_ICONS[key]) {
    return LINE_ICONS[key].replaceAll('currentColor', color);
  }

  return LINE_ICONS.code.replaceAll('currentColor', color);
}
