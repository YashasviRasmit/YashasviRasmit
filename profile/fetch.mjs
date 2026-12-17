import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, '..');
const CONFIG_PATH = path.join(__dirname, 'config.json');
const DATA_DIR = path.join(__dirname, 'data');
const OUT_PATH = path.join(DATA_DIR, 'github.json');

const GRAPHQL_QUERY = `
  query ProfileData($login: String!) {
    user(login: $login) {
      login
      followers {
        totalCount
      }
      pullRequests {
        totalCount
      }
      issues {
        totalCount
      }
      contributionsCollection {
        totalCommitContributions
        restrictedContributionsCount
        contributionYears
        contributionCalendar {
          totalContributions
          weeks {
            contributionDays {
              contributionCount
              date
              weekday
            }
          }
        }
      }
      repositories(
        first: 100
        ownerAffiliations: OWNER
        isFork: false
        orderBy: { field: STARGAZERS, direction: DESC }
      ) {
        totalCount
        nodes {
          name
          stargazerCount
          languages(first: 10, orderBy: { field: SIZE, direction: DESC }) {
            edges {
              size
              node {
                name
                color
              }
            }
          }
        }
      }
    }
  }
`;

// The main query only covers the last 12 months. Sum commits over every contribution year
// so the stats card shows all-time commits instead of just this year's.
async function fetchAllTimeCommits(graphql, username, years) {
  let total = 0;
  for (const year of years) {
    const from = new Date(Date.UTC(year, 0, 1)).toISOString();
    const to = new Date(Date.UTC(year, 11, 31, 23, 59, 59)).toISOString();
    const data = await graphql(
      `query($login: String!, $from: DateTime!, $to: DateTime!) {
        user(login: $login) {
          contributionsCollection(from: $from, to: $to) {
            totalCommitContributions
            restrictedContributionsCount
          }
        }
      }`,
      { login: username, from, to }
    );
    const c = data.user?.contributionsCollection;
    total += (c?.totalCommitContributions ?? 0) + (c?.restrictedContributionsCount ?? 0);
  }
  return total;
}

async function main() {
  const token = process.env.GITHUB_TOKEN?.trim();
  if (!token) {
    console.log('GITHUB_TOKEN is not set. Skipping GitHub GraphQL fetch (renderer will use sample data if no cached data exists).');
    process.exit(0);
  }

  const configRaw = await fs.readFile(CONFIG_PATH, 'utf8');
  const config = JSON.parse(configRaw);
  const username = config.username;

  if (!username) {
    throw new Error('Missing "username" in profile/config.json');
  }

  const graphql = async (query, variables) => {
    const response = await fetch('https://api.github.com/graphql', {
      method: 'POST',
      headers: {
        Authorization: `bearer ${token}`,
        'Content-Type': 'application/json',
        'User-Agent': 'profile-cards-fetcher'
      },
      body: JSON.stringify({ query, variables })
    });
    if (!response.ok) {
      const body = await response.text();
      throw new Error(`GitHub GraphQL API failed (${response.status}): ${body}`);
    }
    const payload = await response.json();
    if (payload.errors?.length) {
      throw new Error(`GitHub GraphQL errors: ${JSON.stringify(payload.errors)}`);
    }
    return payload.data;
  };

  const user = (await graphql(GRAPHQL_QUERY, { login: username }))?.user;
  if (!user) {
    throw new Error(`GitHub user "${username}" not found.`);
  }

  const repos = user.repositories?.nodes ?? [];
  const totalStars = repos.reduce((sum, repo) => sum + (repo.stargazerCount ?? 0), 0);

  const langMap = new Map();
  for (const repo of repos) {
    for (const edge of repo.languages?.edges ?? []) {
      const name = edge.node?.name;
      const size = edge.size ?? 0;
      if (!name || size <= 0) continue;
      const prev = langMap.get(name) ?? { name, size: 0, color: edge.node?.color ?? '#888888' };
      prev.size += size;
      langMap.set(name, prev);
    }
  }

  const totalLangSize = Array.from(langMap.values()).reduce((sum, item) => sum + item.size, 0);
  const languages = Array.from(langMap.values())
    .sort((a, b) => b.size - a.size)
    .map((item) => ({
      name: item.name,
      size: item.size,
      percent: totalLangSize > 0 ? (item.size / totalLangSize) * 100 : 0,
      color: item.color
    }));

  const calendar = user.contributionsCollection?.contributionCalendar ?? {
    totalContributions: 0,
    weeks: []
  };

  const commits = await fetchAllTimeCommits(
    graphql,
    user.login,
    user.contributionsCollection?.contributionYears ?? []
  );

  const result = {
    fetchedAt: new Date().toISOString(),
    username: user.login,
    stats: {
      commits,
      prs: user.pullRequests?.totalCount ?? 0,
      issues: user.issues?.totalCount ?? 0,
      stars: totalStars,
      repos: user.repositories?.totalCount ?? repos.length,
      followers: user.followers?.totalCount ?? 0
    },
    languages,
    calendar
  };

  await fs.mkdir(DATA_DIR, { recursive: true });
  await fs.writeFile(OUT_PATH, JSON.stringify(result, null, 2) + '\n', 'utf8');
  console.log(`Saved GitHub data for @${user.login} to ${path.relative(ROOT_DIR, OUT_PATH)}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
