/**
 * Deterministic sample GitHub data used only when profile/data/github.json is missing.
 * Cards rendered from this data display a "Sample data" label.
 */
export function buildSampleData(username) {
  const weeks = [];
  const baseDate = new Date('2025-12-21T00:00:00Z');
  let totalContributions = 0;

  // Deterministic pseudo-random contribution calendar (53 weeks x 7 days)
  // Includes a clear 21-day longest streak around weeks 30-32 and an active 5-day current streak.
  let seed = 1337;
  const nextRand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };

  const totalDays = 53 * 7;
  const counts = [];
  for (let i = 0; i < totalDays; i++) {
    const dayOfWeek = i % 7;
    const weekendFactor = dayOfWeek === 0 || dayOfWeek === 6 ? 0.55 : 1;
    let count = 0;
    if (i >= 210 && i <= 230) {
      // 21-day longest streak
      count = Math.floor(3 + nextRand() * 9);
    } else if (i >= totalDays - 5) {
      // 5-day current streak
      count = Math.floor(2 + nextRand() * 6);
    } else if (i === totalDays - 6) {
      count = 0;
    } else if (nextRand() < 0.62 * weekendFactor) {
      count = Math.floor(1 + Math.pow(nextRand(), 1.8) * 11);
    }
    counts.push(count);
    totalContributions += count;
  }

  for (let w = 0; w < 53; w++) {
    const days = [];
    for (let d = 0; d < 7; d++) {
      const idx = w * 7 + d;
      const dt = new Date(baseDate.getTime() + idx * 86400000);
      days.push({
        contributionCount: counts[idx],
        date: dt.toISOString().slice(0, 10),
        weekday: d
      });
    }
    weeks.push({ contributionDays: days });
  }

  return {
    isSample: true,
    username,
    stats: {
      commits: 842,
      prs: 34,
      issues: 19,
      stars: 47,
      repos: 18,
      followers: 28
    },
    languages: [
      { name: 'Python', size: 420000, percent: 42, color: '#3572A5' },
      { name: 'JavaScript', size: 310000, percent: 31, color: '#f1e05a' },
      { name: 'TypeScript', size: 150000, percent: 15, color: '#3178c6' },
      { name: 'HTML/CSS', size: 80000, percent: 8, color: '#e34c26' },
      { name: 'Other', size: 40000, percent: 4, color: '#8b8b8b' }
    ],
    calendar: {
      totalContributions,
      weeks
    }
  };
}
