import dotenv from 'dotenv';

dotenv.config();

const parseSuperAdmins = (): string[] => (process.env.SUPER_ADMINS || 'jagraj.singh@bmo.com')
  .split(',')
  .map((email) => email.trim().toLowerCase())
  .filter(Boolean);

const parseGithubDefaultRepos = (): string[] => (process.env.GITHUB_DEFAULT_REPOS || 'CDB_63623')
  .split(',')
  .map((repo) => repo.trim())
  .filter(Boolean);

const superAdmins = parseSuperAdmins();
const githubDefaultRepos = parseGithubDefaultRepos();

const config = {
  port: parseInt(process.env.PORT || '3000', 10),
  nodeEnv: process.env.NODE_ENV || 'development',
  sessionSecret: process.env.SESSION_SECRET || '',
  jwtSecret: process.env.JWT_SECRET || 'your-super-secret-jwt-key-change-this-in-production',
  superAdmins,
  getSuperAdmins: (): string[] => superAdmins,
  isSuperAdmin: (email: string): boolean => superAdmins.includes(email.trim().toLowerCase()),
  proxy: {
    target: process.env.PROXY_TARGET || '',
    username: process.env.PROXY_USERNAME || '',
    password: process.env.PROXY_PASSWORD || '',
  },

  artifactory: {
    baseUrl: process.env.ARTIFACTORY_BASE_URL || '',
    token: process.env.ARTIFACTORY_TOKEN || '',
    envsDashboardDataRefreshInterval: parseInt(process.env.ENVS_DASHBOARD_DATA_REFRESH_INTERVAL || '60000', 10), // default 1 minute
  },

  github: {
    baseUrl: process.env.GITHUB_BASE_URL || 'https://api.github.com',
    token: process.env.GITHUB_TOKEN || '',
    defaultOwner: process.env.GITHUB_DEFAULT_OWNER || 'BMO-Prod',
    defaultRepos: githubDefaultRepos,
  },

  releasePrTracker: {
    // Cached PR data refresh time. Default 1 hour.
    cacheTtlMs: parseInt(process.env.RELEASE_PR_TRACKER_CACHE_TTL_MS || `${60 * 60 * 1000}`, 10),
    // Dedicated token for Release PR tracker GitHub data calls.
    githubPrDataToken: process.env.GITHUB_PR_DATA_TOKEN || process.env.GITHUB_TOKEN || '',
    // Label that identifies a PR is waiting for a code owner review.
    reviewRequiredLabel: process.env.RELEASE_PR_TRACKER_REVIEW_LABEL || 'Platform Review Required',
    // Default code owners (github logins) for platform settings.
    defaultCodeOwners: process.env.CODE_OWNERS || '',
  },

  confluence: {
    baseUrl: process.env.CONFLUENCE_BASE_URL || '',
    apiToken: process.env.CONFLUENCE_API_TOKEN || '',
  },

  jira: {
    baseUrl: process.env.JIRA_BASE_URL || '',
    token: process.env.JIRA_TOKEN || '',
    projectKey: process.env.JIRA_PROJECT_KEY || '',
  },

  cmsBanners: {
    pauseSecondsWemPublish: parseInt(process.env.CMS_BANNERS_WEM_PAUSE_SECONDS || '3', 10),
    wemRequestTimeoutMs: parseInt(process.env.CMS_BANNERS_WEM_REQUEST_TIMEOUT_MS || `${5 * 60 * 1000}`, 10),
    // Shorter timeout for the connection-establishing login call so a blocked/stale
    // connection fails fast (before the 60s gateway timeout) and can be retried.
    wemLoginTimeoutMs: parseInt(process.env.CMS_BANNERS_WEM_LOGIN_TIMEOUT_MS || '20000', 10),
    // Retries for transient connect failures (ETIMEDOUT/ECONNRESET) on login.
    wemConnectRetries: parseInt(process.env.CMS_BANNERS_WEM_CONNECT_RETRIES || '2', 10),
    wemConnectRetryDelayMs: parseInt(process.env.CMS_BANNERS_WEM_CONNECT_RETRY_DELAY_MS || '1500', 10),
  },

  ansible: {
    apiToken: process.env.ANSIBLE_API_TOKEN || '',
    deploymentAlertUrl: process.env.ANSIBLE_DEPLOYMENT_ALERT_URL || '',
  },

  loginCode: {
    ttlMs: parseInt(process.env.LOGIN_CODE_TTL_MS || `${10 * 60 * 1000}`, 10), // 10 minutes
    maxAttempts: parseInt(process.env.LOGIN_CODE_MAX_ATTEMPTS || '5', 10),
  },

  teamPulse: {
    // Secret used to derive the AES key that encrypts Team Pulse data at rest in artifactory.
    encryptionKey: process.env.TEAM_PULSE_ENCRYPTION_KEY || 'change-this-team-pulse-encryption-key-in-production',
  },
};

export default config;
