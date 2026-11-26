/**
 * Read-only, dependency-free Jira pagination adapter. Authentication and the
 * transport are caller supplied, so no credential is stored in Project Reader.
 */
export function createJiraSource({ searchPage, fetchVersions = null, fetchLockdownDates = null, fetchHistoricalVersionStates = null, fetchGameAreas = null, fetchIssueChangelog = null, fetchReleaseContext = null, maxRetries = 2, wait = defaultWait }) {
  if (typeof searchPage !== "function") throw new TypeError("searchPage must be a function");

  return {
    hasIssueChangelogTransport: typeof fetchIssueChangelog === "function",
    async fetchIssues({ jql, fields, pageSize = 50 }) {
      const issues = [];
      let nextPageToken;
      do {
        let attempt = 0;
        while (true) {
          try {
            const page = await searchPage({ jql, fields, maxResults: pageSize, nextPageToken });
            issues.push(...(page.issues ?? []));
            nextPageToken = page.nextPageToken;
            if (page.isLast || !nextPageToken) return issues;
            break;
          } catch (error) {
            if (attempt >= maxRetries || !isRetryable(error)) throw error;
            await wait(retryDelay(error, attempt));
            attempt += 1;
          }
        }
      } while (nextPageToken);
      return issues;
    },
    async fetchVersions(request = {}) {
      if (typeof fetchVersions !== "function") throw new TypeError("source does not provide fetchVersions");
      return fetchVersions(request);
    },
    async fetchLockdownDates(request = {}) {
      if (typeof fetchLockdownDates !== "function") throw new TypeError("source does not provide fetchLockdownDates");
      return fetchLockdownDates(request);
    },
    async fetchHistoricalVersionStates(request = {}) {
      if (typeof fetchHistoricalVersionStates !== "function") throw new TypeError("source does not provide fetchHistoricalVersionStates");
      return fetchHistoricalVersionStates(request);
    },
    async fetchGameAreas(request = {}) {
      if (typeof fetchGameAreas !== "function") throw new TypeError("source does not provide fetchGameAreas");
      return fetchGameAreas(request);
    },
    async fetchReleaseContext(request = {}) {
      if (typeof fetchReleaseContext !== "function") throw new TypeError("source does not provide fetchReleaseContext");
      return fetchReleaseContext(request);
    },
    async fetchIssueChangelog({ game, issueKey, pageSize = 100 } = {}) {
      if (typeof fetchIssueChangelog !== "function") throw new TypeError("source does not provide fetchIssueChangelog");
      const histories = [];
      let nextPageToken;
      do {
        const page = await retry(() => fetchIssueChangelog({ game, issueKey, pageSize, nextPageToken }), maxRetries, wait);
        histories.push(...(page?.histories ?? []));
        nextPageToken = page?.nextPageToken;
        if (page?.isLast || !nextPageToken) return histories;
      } while (nextPageToken);
      return histories;
    },
  };
}

async function retry(operation, maxRetries, wait) {
  let attempt = 0;
  while (true) {
    try { return await operation(); }
    catch (error) {
      if (attempt >= maxRetries || !isRetryable(error)) throw error;
      await wait(retryDelay(error, attempt));
      attempt += 1;
    }
  }
}

function isRetryable(error) { return error?.status === 429 || (error?.status >= 500 && error?.status < 600) || error?.name === "AbortError"; }
function retryDelay(error, attempt) { const serverDelay = Number(error?.retryAfterMs); if (Number.isFinite(serverDelay) && serverDelay >= 0) return serverDelay; const base = 250 * 2 ** attempt; return base + Math.floor(Math.random() * Math.max(1, Math.floor(base * 0.2))); }
function defaultWait(ms) { return new Promise((resolve) => setTimeout(resolve, ms)); }
