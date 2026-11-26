const app = document.querySelector("#app");
const storageKey = "project-q-settings";
const dashboardEntryStorageKey = "project-q-dashboard-entry";
const structuredDataRequiredMessage = "Structured data input is required. Please reach out to the CSO team for more information";
const mockHealthCardsByMode = {
  DEV: [
    {
      name: "Critical Aging",
      value: "1",
      rating: "Yellow",
      oneLiner: "One critical DEV issue is aging past the target window and should remain on the triage radar.",
      dashboardKpiId: "critical_aging",
    },
    {
      name: "Overall Aging",
      value: "18%",
      rating: "Yellow",
      oneLiner: "A moderate share of DEV defects is aging, suggesting steady cleanup is still needed.",
      dashboardKpiId: "overall_aging",
    },
    {
      name: "Resolution Speed",
      value: "9d",
      rating: "Yellow",
      oneLiner: "DEV cycle time is slightly outside the healthiest range, but not yet a severe delivery risk.",
      dashboardKpiId: "resolution_speed",
    },
    {
      name: "Fix Quality",
      value: "4.2%",
      rating: "Green",
      oneLiner: "Reopen rates are low, indicating fixes are generally holding after verification.",
      dashboardKpiId: "fix_quality",
    },
    {
      name: "Leakage Risk",
      value: "4.8%",
      rating: "Yellow",
      oneLiner: "Some DEV defects are escaping later in the flow, but the rate remains manageable.",
      unavailable: true,
    },
    {
      name: "Resolution Outcome Health",
      value: "72%",
      rating: "Yellow",
      oneLiner: "Most resolved DEV bugs are closing cleanly, though outcome quality has room to improve.",
      dashboardKpiId: "resolution_outcome",
    },
  ],
  LIVE: [
    {
      name: "Bug Risk",
      value: "2",
      rating: "Orange",
      oneLiner: "A small number of high-risk LIVE bugs is present and may need focused leadership attention.",
      dashboardKpiId: "bug_risk",
    },
    {
      name: "Critical Aging",
      value: "0",
      rating: "Green",
      oneLiner: "No critical LIVE bugs are aging beyond the expected response window.",
      dashboardKpiId: "critical_aging",
    },
    {
      name: "Overall Aging",
      value: "24%",
      rating: "Orange",
      oneLiner: "A meaningful portion of LIVE defects is aging and should be reduced to lower operational risk.",
      dashboardKpiId: "overall_aging",
    },
    {
      name: "Resolution Speed",
      value: "4d",
      rating: "Yellow",
      oneLiner: "LIVE fixes are moving slightly slower than the healthiest target, but remain within a manageable range.",
      dashboardKpiId: "resolution_speed",
    },
    {
      name: "Hotspot Concentration",
      value: "28%",
      rating: "Yellow",
      oneLiner: "LIVE defects are somewhat concentrated in one component or platform area.",
      dashboardKpiId: "hotspot_concentration",
    },
    {
      name: "Leakage Risk",
      value: "4.8%",
      rating: "Yellow",
      oneLiner: "Some LIVE defects are escaping into the player-facing flow, but the rate remains manageable.",
      dashboardKpiId: "leakage_risk",
    },
    {
      name: "Player-Facing Defect Concentration",
      value: "34%",
      rating: "Orange",
      oneLiner: "Player-facing areas account for a notable share of LIVE defects and may need focused prioritization.",
      dashboardKpiId: "player_facing_defect_concentration",
    },
  ],
};
const healthCardDefinitions = {
  DEV: {
    total_open_bugs: "Tracks the total volume of open DEV defects.",
    critical_aging: "Monitors the aging of critical (P0/P1) bugs to ensure timely resolution.",
    overall_aging: "Tracks the percentage of all open DEV defects that are older than 60 days.",
    resolution_speed: "We measure the cycle time for each defect priority.",
    fix_quality: "Evaluates the rate at which resolved defects are reopened.",
    leakage_risk: "Monitors the rate of defects that escape from DEV to LIVE.",
    resolution_outcome: "Assesses the health of bug resolutions by comparing fixed/verified outcomes to deferred or invalid ones.",
  },
  LIVE: {
    total_open_bugs: "Measures the total number of open defects in the LIVE environment.",
    critical_aging: "Tracks the age of unresolved critical (P0/P1) bugs in days.",
    overall_aging: "Measures the percentage of all open defects that have been unresolved for over 45 days.",
    resolution_speed: "We measure the cycle time for each defect priority.",
    bug_risk: "Evaluates the proportion of high-priority (P0/P1) bugs among all open LIVE bugs.",
    leakage_risk: "Tracks the percentage of defects that escape to the LIVE environment relative to total created defects.",
    hotspot_concentration: "Identifies the concentration of open defects within specific components or platforms.",
    player_facing_defect_concentration: "Measures the proportion of open defects affecting player-facing components.",
  },
};
const state = {
  config: null,
  route: { name: "home" },
  selectedGameId: null,
  mode: "LIVE",
  settings: loadSettings(),
  error: null,
  health: null,
  healthLoading: false,
  healthLoadingPercent: 0,
  healthLoadingTimer: null,
  healthRequestId: 0,
  dashboard: null,
  dashboardEntry: loadDashboardEntry(),
  dashboardLoading: false,
  dashboardLoadingTimer: null,
  dashboardProgress: null,
  dashboardProgressTimer: null,
  dashboardRequestId: 0,
  dashboardOptions: {
    view: "trend",
    window: "1m",
    snapshotDate: todayForInput(),
    releaseOverlay: "yes",
    hotspotRiskLegend: "show",
    hotspotConcentrationLegend: "show",
    hotspotPriorityMixComponent: "",
    leakageRelease: "",
  },
  refreshTimer: null,
};

init();

async function init() {
  applyAppearance();
  bindEvents();

  try {
    state.config = await api("/api/config");
    routeFromHash();
  } catch (error) {
    state.error = error.message;
    render();
  }
}

function bindEvents() {
  window.addEventListener("hashchange", routeFromHash);

  app.addEventListener("click", async (event) => {
    const target = event.target.closest("[data-action]");
    if (!target) return;

    const action = target.dataset.action;

    if (action === "home") navigate("/");
    if (action === "settings") navigate("/settings");
    if (action === "select-game") navigate(`/game/${target.dataset.gameId}`);
    if (action === "portfolio") navigate("/");
    if (action === "summary") navigate(`/game/${state.selectedGameId}`);
    if (action === "dashboard") {
      const kpiId = target.dataset.kpiId || "total_open_bugs";
      if (kpiId === "leakage_risk") {
        state.dashboardOptions = { ...state.dashboardOptions, leakageRelease: "" };
      }
      if (kpiId === "hotspot_concentration") {
        state.dashboardOptions = { ...state.dashboardOptions, window: "3m" };
      }
      rememberDashboardEntry({
        gameId: state.selectedGameId,
        kpiId,
        cardName: target.dataset.cardName || target.querySelector("strong")?.textContent?.trim() || "Health Card",
        mode: state.mode,
      });
      navigate(`/game/${state.selectedGameId}/dashboard/${kpiId}`);
    }
    if (action === "refresh") refreshCurrentView();
    if (action === "set-mode") {
      state.mode = target.dataset.mode;
      await refreshCurrentView({ keepCache: true });
    }
    if (action === "set-setting") {
      updateSetting(target.dataset.setting, target.dataset.value);
    }
    if (action === "set-dashboard-option") {
      await updateDashboardOption(target.dataset.option, target.dataset.value);
    }
  });

  app.addEventListener("change", async (event) => {
    const target = event.target.closest("[data-action]");
    if (!target) return;

    if (target.dataset.action === "set-dashboard-date") {
      await updateDashboardOption("snapshotDate", target.value);
    }

    if (target.dataset.action === "set-hotspot-priority-mix-component") {
      state.dashboardOptions = {
        ...state.dashboardOptions,
        hotspotPriorityMixComponent: target.value,
      };
      render();
    }

    if (target.dataset.action === "set-leakage-release") {
      await updateDashboardOption("leakageRelease", target.value);
    }
  });
}

function routeFromHash() {
  const hash = window.location.hash.replace(/^#/, "") || "/";
  const parts = hash.split("/").filter(Boolean);

  if (parts[0] === "settings") {
    state.route = { name: "settings" };
  } else if (parts[0] === "game" && parts[1] && parts[2] === "dashboard") {
    state.selectedGameId = parts[1];
    state.route = { name: "dashboard", gameId: parts[1], kpiId: parts[3] || "total_open_bugs" };
    if (state.route.kpiId === "hotspot_concentration" && state.dashboardOptions.window === "1m") {
      state.dashboardOptions = { ...state.dashboardOptions, window: "3m" };
    }
    const dashboardEntry = getMatchingDashboardEntry();
    if (dashboardEntry?.mode) {
      state.mode = dashboardEntry.mode;
    }
  } else if (parts[0] === "game" && parts[1]) {
    state.selectedGameId = parts[1];
    state.route = { name: "summary", gameId: parts[1] };
  } else {
    state.route = { name: "home" };
  }

  loadRouteData();
}

async function loadRouteData(options = {}) {
  state.error = null;
  clearRefreshTimer();
  const isSummaryRoute = state.route.name === "summary";
  const isDashboardRoute = state.route.name === "dashboard";
  const healthRequestId = isSummaryRoute ? startHealthLoading() : null;
  const dashboardRequestId = isDashboardRoute ? startDelayedDashboardLoading() : null;

  if (!isSummaryRoute) {
    stopHealthLoading();
    state.healthRequestId += 1;
  }

  if (!isDashboardRoute) {
    clearDashboardLoadingTimer();
    stopDashboardProgressPolling();
    state.dashboardProgress = null;
    state.dashboardLoading = false;
    state.dashboardRequestId += 1;
  }

  if (!state.config) {
    render();
    return;
  }

  render();
  if (isDashboardRoute) {
    startDashboardProgressPolling(dashboardRequestId);
  }

  try {
    if (state.route.name === "summary") {
      const health = await fetchHealth(options.refresh);
      if (healthRequestId !== state.healthRequestId || state.route.name !== "summary") {
        return;
      }
      state.health = health;
      stopHealthLoading({ complete: true });
    }

    if (state.route.name === "dashboard") {
      const dashboard = await fetchDashboard(options.refresh);
      if (dashboardRequestId !== state.dashboardRequestId || state.route.name !== "dashboard") {
        return;
      }
      if (dashboard.kpiId === "leakage_risk" && dashboard.selectedRelease?.name) {
        state.dashboardOptions = {
          ...state.dashboardOptions,
          leakageRelease: dashboard.selectedRelease.name,
        };
      }
      stopDashboardProgressPolling();
      clearDashboardLoadingTimer();
      state.dashboard = dashboard;
      state.dashboardLoading = false;
      state.dashboardProgress = null;
    }

    render();
    setupRefreshTimer();
  } catch (error) {
    if (isSummaryRoute && healthRequestId !== state.healthRequestId) {
      return;
    }
    if (isDashboardRoute && dashboardRequestId !== state.dashboardRequestId) {
      return;
    }
    stopHealthLoading();
    stopDashboardProgressPolling();
    clearDashboardLoadingTimer();
    state.dashboardLoading = false;
    state.dashboardProgress = null;
    state.error = error.message;
    render();
  }
}

function startHealthLoading() {
  stopHealthLoading();
  state.health = null;
  state.healthLoading = true;
  state.healthLoadingPercent = 8;
  const requestId = ++state.healthRequestId;
  const startedAt = Date.now();
  state.healthLoadingTimer = window.setInterval(() => {
    if (!state.healthLoading || requestId !== state.healthRequestId) {
      return;
    }
    // The API does not expose work units for summary requests, so this is an
    // honest elapsed-time indicator that intentionally stops short of 100%.
    const elapsedSeconds = (Date.now() - startedAt) / 1000;
    state.healthLoadingPercent = Math.min(92, Math.round(8 + (84 * (1 - Math.exp(-elapsedSeconds / 2)))));
    render();
  }, 180);
  return requestId;
}

function stopHealthLoading({ complete = false } = {}) {
  if (state.healthLoadingTimer) {
    window.clearInterval(state.healthLoadingTimer);
    state.healthLoadingTimer = null;
  }
  state.healthLoading = false;
  state.healthLoadingPercent = complete ? 100 : 0;
}

async function refreshCurrentView(options = {}) {
  if (state.route.name !== "summary" && state.route.name !== "dashboard") {
    return;
  }

  await loadRouteData({ refresh: !options.keepCache });
}

async function fetchHealth(refresh = false) {
  return api(`/api/health?gameId=${encodeURIComponent(state.selectedGameId)}&mode=${state.mode}&refresh=${refresh ? "1" : "0"}`);
}

async function fetchDashboard(refresh = false) {
  const rangeInMonths = dashboardWindowToMonths(state.dashboardOptions.window);
  const dashboardMode = getDashboardMode();
  const kpiId = state.route.kpiId || "total_open_bugs";
  const params = new URLSearchParams({
    gameId: state.selectedGameId,
    kpiId,
    mode: dashboardMode,
    refresh: refresh ? "1" : "0",
    view: state.dashboardOptions.view,
    rangeInMonths: String(rangeInMonths),
    snapshotDate: state.dashboardOptions.snapshotDate,
  });
  if (kpiId === "leakage_risk" && state.dashboardOptions.leakageRelease) {
    params.set("releaseName", state.dashboardOptions.leakageRelease);
  }
  return api(`/api/dashboard?${params.toString()}`);
}

async function fetchDashboardProgress() {
  const rangeInMonths = dashboardWindowToMonths(state.dashboardOptions.window);
  const dashboardMode = getDashboardMode();
  const kpiId = state.route.kpiId || "total_open_bugs";
  const params = new URLSearchParams({
    gameId: state.selectedGameId,
    kpiId,
    mode: dashboardMode,
    view: state.dashboardOptions.view,
    rangeInMonths: String(rangeInMonths),
  });
  if (kpiId === "leakage_risk" && state.dashboardOptions.leakageRelease) {
    params.set("releaseName", state.dashboardOptions.leakageRelease);
  }
  return api(`/api/dashboard-progress?${params.toString()}`);
}

function setupRefreshTimer() {
  clearRefreshTimer();
  const minutes = refreshMinutes(state.settings.refreshRate);

  if (!minutes || state.route.name === "home" || state.route.name === "settings") {
    return;
  }

  state.refreshTimer = window.setInterval(() => {
    refreshCurrentView();
  }, minutes * 60 * 1000);
}

function clearRefreshTimer() {
  if (state.refreshTimer) {
    window.clearInterval(state.refreshTimer);
    state.refreshTimer = null;
  }
}

function startDelayedDashboardLoading() {
  clearDashboardLoadingTimer();
  state.dashboardRequestId += 1;
  state.dashboardProgress = null;
  const requestId = state.dashboardRequestId;
  const canKeepCurrentDashboardVisible = dashboardCanStayVisible(state.dashboard);

  state.dashboardLoading = !canKeepCurrentDashboardVisible;

  if (!canKeepCurrentDashboardVisible) {
    return requestId;
  }

  state.dashboardLoadingTimer = window.setTimeout(() => {
    if (requestId !== state.dashboardRequestId || state.route.name !== "dashboard") {
      return;
    }

    state.dashboardLoading = true;
    render();
  }, 1000);

  return requestId;
}

function startDashboardProgressPolling(requestId) {
  stopDashboardProgressPolling();

  if (!requestId || state.route.name !== "dashboard") {
    return;
  }

  const poll = async () => {
    if (requestId !== state.dashboardRequestId || state.route.name !== "dashboard") {
      return;
    }

    try {
      state.dashboardProgress = await fetchDashboardProgress();
    } catch (error) {
      state.dashboardProgress = {
        status: "error",
        percent: 0,
        covered: 0,
        expected: 0,
        message: error.message,
        items: [],
      };
    }

    if (requestId !== state.dashboardRequestId || state.route.name !== "dashboard") {
      return;
    }

    if (state.dashboardLoading) {
      render();
    }

    state.dashboardProgressTimer = window.setTimeout(poll, 1000);
  };

  poll();
}

function dashboardCanStayVisible(dashboard) {
  if (!dashboard) {
    return false;
  }

  const rangeInMonths = dashboardWindowToMonths(state.dashboardOptions.window);
  const matchesCurrentOptions = (
    dashboard.kpiId === (state.route.kpiId || "total_open_bugs")
    && normalizeMode(dashboard.mode) === getDashboardMode()
    && dashboard.view === state.dashboardOptions.view
    && Number(dashboard.rangeInMonths) === rangeInMonths
    && dashboard.snapshotDate === state.dashboardOptions.snapshotDate
  );

  if (!matchesCurrentOptions) {
    return false;
  }

  if (
    dashboard.kpiId === "leakage_risk"
    && state.dashboardOptions.leakageRelease
    && dashboard.selectedRelease?.name !== state.dashboardOptions.leakageRelease
  ) {
    return false;
  }

  return dashboard.view !== "trend" || hasCompleteDashboardTrendData(dashboard);
}

function hasCompleteDashboardTrendData(dashboard) {
  const expectedDates = getDateKeysBetween(dashboard.rangeStartDate, dashboard.rangeEndDate);
  if (dashboard.kpiId === "overall_aging" || dashboard.kpiId === "critical_aging") {
    const priorityFields = getPriorityAgePriorities(dashboard).map((priority) => priority.key);
    return (
      hasDailyPointCoverage(dashboard.ageDistributionDataPoints, expectedDates, ageBuckets.map((bucket) => bucket.key))
      && hasDailyPointCoverage(dashboard.priorityAgeDataPoints, expectedDates, priorityFields)
    );
  }

  if (dashboard.kpiId === "resolution_speed") {
    return (
      hasDailyPointRecords(dashboard.cycleTimeDataPoints, expectedDates)
      && hasDailyPointRecords(dashboard.cycleTimePriorityDataPoints, expectedDates)
    );
  }

  if (dashboard.kpiId === "fix_quality") {
    return hasDailyPointRecords(dashboard.fixQualityDataPoints, expectedDates);
  }

  if (dashboard.kpiId === "resolution_outcome") {
    return hasDailyPointCoverage(
      dashboard.resolutionOutcomeDataPoints,
      expectedDates,
      getResolutionOutcomeBuckets(dashboard).map((bucket) => bucket.key),
    );
  }

  if (dashboard.kpiId === "leakage_risk") {
    return hasDailyPointRecords(dashboard.leakageSnapshots, expectedDates);
  }

  if (dashboard.kpiId === "player_facing_defect_concentration") {
    return hasDailyPointRecords(dashboard.playerFacingDataPoints, expectedDates);
  }

  if (dashboard.kpiId === "bug_risk") {
    return hasDailyPointCoverage(dashboard.priorityDataPoints, expectedDates, getDashboardPriorityBuckets(dashboard).map((bucket) => bucket.key));
  }

  if (dashboard.kpiId === "hotspot_concentration") {
    return hasDailyPointRecords(dashboard.componentDataPoints, expectedDates);
  }

  return (
    hasDailyPointCoverage(dashboard.dataPoints, expectedDates, ["value"])
    && hasDailyPointCoverage(dashboard.liveDevDataPoints, expectedDates, ["live", "dev"])
    && hasDailyPointCoverage(dashboard.createdResolvedDataPoints, expectedDates, ["created", "resolved"])
    && hasDailyPointCoverage(dashboard.priorityDataPoints, expectedDates, getDashboardPriorityBuckets(dashboard).map((bucket) => bucket.key))
  );
}

function hasDailyPointCoverage(points, expectedDates, numericFields) {
  if (!Array.isArray(points) || !points.length || !expectedDates.length) {
    return false;
  }

  const pointsByDate = new Map(points.map((point) => [point.date, point]));
  return expectedDates.every((date) => {
    const point = pointsByDate.get(date);
    return point && numericFields.every((field) => Number.isFinite(Number(point[field])));
  });
}

function hasDailyPointRecords(points, expectedDates) {
  if (!Array.isArray(points) || !points.length || !expectedDates.length) {
    return false;
  }

  const dates = new Set(points.map((point) => point.date));
  return expectedDates.every((date) => dates.has(date));
}

function hasMetricValue(value) {
  return value !== null && value !== undefined && value !== "" && Number.isFinite(Number(value));
}

function clearDashboardLoadingTimer() {
  if (state.dashboardLoadingTimer) {
    window.clearTimeout(state.dashboardLoadingTimer);
    state.dashboardLoadingTimer = null;
  }
}

function stopDashboardProgressPolling() {
  if (state.dashboardProgressTimer) {
    window.clearTimeout(state.dashboardProgressTimer);
    state.dashboardProgressTimer = null;
  }
}

function render() {
  if (!state.config && !state.error) {
    app.innerHTML = renderShell(renderLoading());
    hydrateIcons();
    return;
  }

  let content = "";
  if (state.error) content = renderError(state.error);
  else if (state.route.name === "settings") content = renderSettings();
  else if (state.route.name === "summary") content = renderSummary();
  else if (state.route.name === "dashboard") content = renderDashboard();
  else content = renderHome();

  app.innerHTML = renderShell(content);
  hydrateIcons();
}

function renderShell(content) {
  const selectedGame = getSelectedGame();
  const showGameContext = selectedGame && ["summary", "dashboard"].includes(state.route.name);
  const context = showGameContext
    ? `<button class="game-context" data-action="${state.route.name === "dashboard" ? "summary" : "select-game"}" data-game-id="${escapeHtml(selectedGame.id)}">
        <img src="${escapeHtml(selectedGame.iconPath)}" alt="">
        <span>${escapeHtml(selectedGame.displayName)}</span>
      </button>`
    : `<span class="topbar-spacer"></span>`;

  return `
    <header class="topbar">
      <button class="brand" data-action="home" aria-label="Go to home">
        <span class="brand-mark">Q</span>
        <span class="brand-name">Project Q</span>
      </button>
      ${context}
      <button class="icon-button" data-action="settings" aria-label="Open settings" title="Settings">
        <i data-lucide="settings"></i>
      </button>
    </header>
    <main class="screen">
      ${content}
    </main>
  `;
}

function renderHome() {
  const games = state.config.games.map((game) => `
    <article class="project-card">
      <button class="project-main" data-action="select-game" data-game-id="${escapeHtml(game.id)}">
        <img src="${escapeHtml(game.iconPath)}" alt="">
        <span>${escapeHtml(game.displayName)}</span>
      </button>
    </article>
  `).join("");

  return `
    <section class="page-header">
      <div>
        <h1>Project Selection</h1>
      </div>
      <button class="secondary-button" data-action="portfolio" disabled>
        <i data-lucide="layout-dashboard"></i>
        <span>Portfolio view</span>
      </button>
    </section>
    <section class="project-grid">
      ${games}
    </section>
  `;
}

function renderSummary() {
  const game = getSelectedGame();
  if (!game) return renderError("Unknown game selection.");

  const health = state.health;
  if (state.healthLoading || !health) {
    return renderSummaryLoadingState();
  }
  const realCard = health ? renderOpenDefectLoadCard(health) : renderLoadingCard();
  const mockCards = health
    ? getMockHealthCards(health.mode).map((card) => renderMockHealthCard(applyHealthCardScore(card, health))).join("")
    : "";

  return `
    ${renderContextHeader("Game Health Summary Page", "summary-context-header")}
    <section class="summary-card-grid">
      ${realCard}
      ${mockCards}
    </section>
    ${health ? `<p class="summary-source">Source: ${escapeHtml(getSummarySourceLabel(health))}</p>` : ""}
  `;
}

function renderSummaryLoadingState() {
  const percent = Math.max(0, Math.min(100, Math.round(Number(state.healthLoadingPercent) || 0)));
  return `
    <section class="summary-loading-state" aria-live="polite" aria-busy="true">
      <strong>Loading</strong>
      <div class="loading-progress" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${percent}" aria-label="Game health loading progress">
        <span style="width: ${percent}%"></span>
      </div>
      <span class="loading-progress-meta">${percent}% loaded</span>
    </section>
  `;
}

function getSummarySourceLabel(health) {
  return String(health?.source || "").includes("Project Reader") ? "Project Reader" : "Project Q";
}

function renderOpenDefectLoadCard(health) {
  const cardName = getOpenDefectLoadLabel(health.mode);
  if (health.scoringUnavailable) {
    const definitionAttrs = healthCardDefinitionAttrs(health.mode, "total_open_bugs", {
      unavailable: true,
      unavailableType: health.unavailableType,
      unavailableDetail: health.unavailableDetail,
    });
    return `
      <button class="health-card unavailable-health-card" data-action="dashboard" data-kpi-id="total_open_bugs" data-card-name="${escapeHtml(cardName)}"${definitionAttrs}>
        <span class="card-row">
          <strong>${escapeHtml(cardName)}</strong>
          <span class="unavailable-dot" aria-hidden="true"></span>
        </span>
        <span class="data-unavailable-message">${escapeHtml(getUnavailableCardLabel(health.unavailableType, health.unavailableMessage))}</span>
      </button>
    `;
  }

  const definitionAttrs = healthCardDefinitionAttrs(health.mode, "total_open_bugs");
  return `
    <button class="health-card ${ratingClass(health.rating)}" data-action="dashboard" data-kpi-id="total_open_bugs" data-card-name="${escapeHtml(cardName)}"${definitionAttrs}>
      <span class="card-row">
        <strong>${escapeHtml(cardName)}</strong>
        ${statusDot(health.rating)}
      </span>
      <span class="one-liner">${escapeHtml(health.oneLiner)}</span>
    </button>
  `;
}

function renderMockHealthCard(card) {
  if (card.unavailable) {
    const definitionAttrs = healthCardDefinitionAttrs(state.mode, getHealthCardDefinitionKey(card), {
      unavailable: true,
      unavailableType: "data_unavailable",
    });
    return `
      <article class="health-card mock-health-card unavailable-health-card"${definitionAttrs}>
        <span class="card-row">
          <strong>${escapeHtml(card.name)}</strong>
          <span class="unavailable-dot" aria-hidden="true"></span>
        </span>
        <span class="data-unavailable-message">Data not available</span>
      </article>
    `;
  }

  if (card.scoringUnavailable) {
    const definitionAttrs = healthCardDefinitionAttrs(state.mode, getHealthCardDefinitionKey(card), {
      unavailable: true,
      unavailableType: card.unavailableType,
      unavailableDetail: card.unavailableDetail,
    });
    const tagName = card.dashboardKpiId ? "button" : "article";
    const actionAttrs = card.dashboardKpiId
      ? ` data-action="dashboard" data-kpi-id="${escapeHtml(card.dashboardKpiId)}" data-card-name="${escapeHtml(card.name)}"`
      : "";
    return `
      <${tagName} class="health-card unavailable-health-card"${actionAttrs}${definitionAttrs}>
        <span class="card-row">
          <strong>${escapeHtml(card.name)}</strong>
          <span class="unavailable-dot" aria-hidden="true"></span>
        </span>
        <span class="data-unavailable-message">${escapeHtml(getUnavailableCardLabel(card.unavailableType, card.unavailableMessage))}</span>
      </${tagName}>
    `;
  }

  const definitionAttrs = healthCardDefinitionAttrs(state.mode, getHealthCardDefinitionKey(card));
  if (card.dashboardKpiId) {
    return `
      <button class="health-card ${ratingClass(card.rating)}" data-action="dashboard" data-kpi-id="${escapeHtml(card.dashboardKpiId)}" data-card-name="${escapeHtml(card.name)}"${definitionAttrs}>
        <span class="card-row">
          <strong>${escapeHtml(card.name)}</strong>
          ${statusDot(card.rating)}
        </span>
        <span class="one-liner">${escapeHtml(card.oneLiner)}</span>
      </button>
    `;
  }

  return `
    <article class="health-card mock-health-card ${ratingClass(card.rating)}"${definitionAttrs}>
      <span class="card-row">
        <strong>${escapeHtml(card.name)}</strong>
        ${statusDot(card.rating)}
      </span>
      <span class="one-liner">${escapeHtml(card.oneLiner)}</span>
    </article>
  `;
}

function applyHealthCardScore(card, health) {
  const score = health?.healthCards?.[card.dashboardKpiId];
  if (!score || card.unavailable) {
    return card;
  }

  if (score.available === false) {
    return {
      ...card,
      rating: "",
      scoringUnavailable: true,
      unavailableMessage: score.message || "Data not available",
      unavailableType: score.unavailableType || "data_unavailable",
      unavailableDetail: score.unavailableDetail || null,
    };
  }

  return {
    ...card,
    rating: score.rating || card.rating,
    oneLiner: score.oneLiner || card.oneLiner,
  };
}

function getOpenDefectLoadLabel(mode) {
  return "Open Defect Load";
}

function getHealthCardDefinitionKey(card) {
  if (card?.dashboardKpiId) {
    return card.dashboardKpiId;
  }

  const normalizedName = String(card?.name || "").trim().toLowerCase();
  if (normalizedName === "leakage risk") {
    return "leakage_risk";
  }

  return normalizedName.replaceAll(/[^a-z0-9]+/g, "_").replaceAll(/^_+|_+$/g, "");
}

function healthCardDefinitionAttrs(mode, key, availability = {}) {
  if (availability.unavailable) {
    const unavailableDefinition = availability.unavailableType === "insufficient_sample"
      ? availability.unavailableDetail || "The available sample does not meet the minimum required for a reliable rating."
      : structuredDataRequiredMessage;
    return ` data-definition="${escapeHtml(unavailableDefinition)}"`;
  }

  const normalizedMode = String(mode || state.mode).toUpperCase() === "LIVE" ? "LIVE" : "DEV";
  const game = getSelectedGame();
  const baseDefinition = healthCardDefinitions[normalizedMode]?.[key];
  const isDice = String(game?.jiraProjectKey || "").toUpperCase() === "DICEPROJ";
  const isScrabble = String(game?.jiraProjectKey || "").toUpperCase() === "SCR";
  const isWof = String(game?.jiraProjectKey || "").toUpperCase() === "WOF";
  const definition = (isDice || isScrabble) && normalizedMode === "DEV" && key === "leakage_risk"
    ? "Monitors bugs that escape from development into release testing after lockdown."
    : isDice
    ? String(baseDefinition || "")
      .replaceAll("P0/P1", "Blocker/Critical")
      .replaceAll("components", "features")
    : isScrabble
    ? String(baseDefinition || "").replaceAll("P0/P1", "P0/Blocker/P1")
    : isWof
    ? String(baseDefinition || "").replaceAll("P0/P1", "Blocker/Critical")
    : baseDefinition;
  return definition ? ` data-definition="${escapeHtml(definition)}"` : "";
}

function getUnavailableCardLabel(unavailableType, fallbackMessage) {
  return unavailableType === "insufficient_sample"
    ? "Insufficient sample"
    : fallbackMessage || "Data not available";
}

function getMockHealthCards(mode) {
  const normalizedMode = String(mode || state.mode).toUpperCase() === "LIVE" ? "LIVE" : "DEV";
  const game = getSelectedGame();
  const cards = mockHealthCardsByMode[normalizedMode] || [];
  const projectKey = String(game?.jiraProjectKey || "").toUpperCase();
  if (projectKey === "DICEPROJ") {
    return cards.map((card) => {
      const cardKey = getHealthCardDefinitionKey(card);
      if (normalizedMode === "DEV" && cardKey === "leakage_risk") {
        return {
          ...card,
          dashboardKpiId: "leakage_risk",
          unavailable: false,
        };
      }
      if (
        normalizedMode === "LIVE"
        && card.dashboardKpiId === "player_facing_defect_concentration"
      ) {
        return { ...card, unavailable: true };
      }

      return card;
    });
  }

  if (projectKey === "SCR") {
    return cards.map((card) => {
      const cardKey = getHealthCardDefinitionKey(card);
      if (normalizedMode === "DEV" && cardKey === "leakage_risk") {
        return {
          ...card,
          dashboardKpiId: "leakage_risk",
          unavailable: false,
        };
      }
      if (
        normalizedMode === "LIVE" && [
          "hotspot_concentration",
          "player_facing_defect_concentration",
        ].includes(card.dashboardKpiId)
      ) {
        return { ...card, unavailable: true };
      }
      return card;
    });
  }

  if (projectKey === "WOF") {
    return cards.map((card) => {
      const cardKey = getHealthCardDefinitionKey(card);
      if (normalizedMode === "DEV" && cardKey === "leakage_risk") {
        return {
          ...card,
          dashboardKpiId: "",
          unavailable: true,
        };
      }
      if (
        normalizedMode === "LIVE" && [
          "hotspot_concentration",
          "player_facing_defect_concentration",
        ].includes(card.dashboardKpiId)
      ) {
        return {
          ...card,
          dashboardKpiId: "",
          unavailable: true,
        };
      }
      return card;
    });
  }

  if (projectKey !== "SPACE") {
    return cards
      .filter((card) => card.dashboardKpiId !== "leakage_risk")
      .map((card) => (
        card.dashboardKpiId === "player_facing_defect_concentration"
          ? { ...card, dashboardKpiId: "", unavailable: true }
          : card.dashboardKpiId === "resolution_outcome"
          ? { ...card, dashboardKpiId: "" }
          : card
      ));
  }

  return cards;
}

function renderDashboard() {
  const game = getSelectedGame();
  if (!game) return renderError("Unknown game selection.");

  const dashboard = state.dashboard;
  const body = state.dashboardLoading ? `
    <section class="total-bugs-dashboard dashboard-loading-dashboard">
      <article class="bug-chart-panel">
        ${renderDashboardLoadingState()}
      </article>
    </section>
  ` : dashboard ? `
    <section class="total-bugs-dashboard ${dashboard.kpiId === "overall_aging" ? "overall-aging-dashboard" : ""} ${dashboard.kpiId === "leakage_risk" ? "leakage-risk-dashboard" : ""}">
      ${renderDashboardPanels(dashboard)}
    </section>
  ` : renderLoading();

  return `
    ${renderContextHeader(getDashboardScreenTitle(), "", { showModeToggle: false })}
    ${renderViewingOptions()}
    ${dashboard?.source ? `<p class="summary-source">Dashboard source: ${dashboard.source.includes("Project Reader") ? "Project Reader" : "Project Q"}</p>` : ""}
    ${body}
  `;
}

function renderDashboardLoadingState() {
  const progress = state.dashboardProgress;
  const percent = Number.isFinite(Number(progress?.percent))
    ? Math.min(100, Math.max(0, Number(progress.percent)))
    : 0;
  const progressLabel = progress?.expected
    ? `${formatNumber(progress.covered)} of ${formatNumber(progress.expected)} daily records ready`
    : "Checking saved Jira history.";
  const message = progress?.message || "Preparing the selected Jira snapshot range.";
  const isError = progress?.status === "error";

  return `
    <div class="dashboard-loading-state ${isError ? "is-error" : ""}">
      <strong>${isError ? "Loading issue" : "Loading Information"}</strong>
      <div class="loading-progress" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.round(percent)}" aria-label="Jira loading progress">
        <span style="width: ${round(percent)}%"></span>
      </div>
      <span class="loading-progress-meta">${Math.round(percent)}% loaded - ${escapeHtml(progressLabel)}</span>
      <span>${escapeHtml(message)}</span>
    </div>
  `;
}

function renderDashboardPanels(dashboard) {
  if (dashboard.unavailable) {
    return renderDashboardUnavailable(dashboard);
  }

  if (dashboard.kpiId === "overall_aging") {
    return renderOverallAgingDashboard(dashboard);
  }

  if (dashboard.kpiId === "critical_aging") {
    return renderCriticalAgingDashboard(dashboard);
  }

  if (dashboard.kpiId === "resolution_speed") {
    return renderResolutionSpeedDashboard(dashboard);
  }

  if (dashboard.kpiId === "fix_quality") {
    return renderFixQualityDashboard(dashboard);
  }

  if (dashboard.kpiId === "resolution_outcome") {
    return renderResolutionOutcomeDashboard(dashboard);
  }

  if (dashboard.kpiId === "bug_risk") {
    return renderBugRiskDashboard(dashboard);
  }

  if (dashboard.kpiId === "hotspot_concentration") {
    return renderHotspotConcentrationDashboard(dashboard);
  }

  if (dashboard.kpiId === "leakage_risk") {
    return renderLeakageRiskDashboard(dashboard);
  }

  if (dashboard.kpiId === "player_facing_defect_concentration") {
    return renderPlayerFacingDashboard(dashboard);
  }

  return renderTotalBugsDashboard(dashboard);
}

function renderDashboardUnavailable(dashboard) {
  return `
    <article class="bug-chart-panel dashboard-unavailable-state">
      <h2>Data unavailable</h2>
      <p>${escapeHtml(dashboard.message || "Data not available")}</p>
      <p>This dashboard is not using legacy data while Project Reader is the selected source.</p>
    </article>
  `;
}

function renderTotalBugsDashboard(dashboard) {
  return ["r1c1", "r1c2", "r2c1", "r2c2"]
    .map((position) => renderTotalBugsDashboardPanel(dashboard, position))
    .join("");
}

function renderOverallAgingDashboard(dashboard) {
  return [
    renderAgeDistributionPanel(dashboard, "r1c1"),
    renderPriorityAgePanel(dashboard, "r1c2"),
  ].join("");
}

function renderCriticalAgingDashboard(dashboard) {
  return [
    renderAgeDistributionPanel(dashboard, "r1c1"),
    renderPriorityAgePanel(dashboard, "r1c2"),
  ].join("");
}

function renderResolutionSpeedDashboard(dashboard) {
  return ["r1c1", "r1c2"]
    .map((position) => renderResolutionSpeedPanel(dashboard, position))
    .join("");
}

function renderFixQualityDashboard(dashboard) {
  return [
    renderFixQualityRatePanel(dashboard, "r1c1"),
    renderFixQualityTimePanel(dashboard, "r1c2"),
  ].join("");
}

function renderResolutionOutcomeDashboard(dashboard) {
  return [
    renderResolutionOutcomeBreakdownPanel(dashboard, "r1c1"),
    renderResolutionOutcomeRatioPanel(dashboard, "r1c2"),
  ].join("");
}

function renderBugRiskDashboard(dashboard) {
  return ["r1c1", "r1c2", "r2c1"]
    .map((position) => renderBugRiskPanel(dashboard, position))
    .join("");
}

function renderHotspotConcentrationDashboard(dashboard) {
  return `
    ${["r1c1", "r1c2", "r2c1"].map((position) => renderHotspotPanel(dashboard, position)).join("")}
  `;
}

function renderLeakageRiskDashboard(dashboard) {
  return `
    ${renderLeakageReleaseSelector(dashboard)}
    ${renderLeakageDistributionPanel(dashboard, "r1c1")}
    ${renderLeakageRatePanel(dashboard, "r1c2")}
  `;
}

function renderPlayerFacingDashboard(dashboard) {
  return [
    renderPlayerFacingSharePanel(dashboard, "r1c1"),
    renderPlayerFacingBreakdownPanel(dashboard, "r1c2"),
  ].join("");
}

function getDashboardScreenTitle() {
  if ((state.route.kpiId || "") === "leakage_risk") {
    return `Leakage Risk (${getDashboardMode()})`;
  }

  if ((state.route.kpiId || "") === "resolution_outcome") {
    return "Resolution Outcome Health (DEV)";
  }

  if ((state.route.kpiId || "") === "player_facing_defect_concentration") {
    return "Player-Facing Defect Concentration (LIVE)";
  }

  const dashboardEntry = getMatchingDashboardEntry();
  const cardName = dashboardEntry?.cardName || state.dashboard?.kpiName || "Health Card";
  return `${cardName} (${getDashboardMode()})`;
}

function getDashboardMode() {
  return normalizeMode(getMatchingDashboardEntry()?.mode || state.mode);
}

function getMatchingDashboardEntry() {
  const entry = state.dashboardEntry;
  const routeKpiId = state.route.kpiId || "total_open_bugs";
  if (!entry || entry.gameId !== state.selectedGameId || entry.kpiId !== routeKpiId) {
    return null;
  }
  return entry;
}

function rememberDashboardEntry(entry) {
  const dashboardEntry = {
    gameId: entry.gameId,
    kpiId: entry.kpiId,
    cardName: entry.cardName,
    mode: normalizeMode(entry.mode),
  };
  state.dashboardEntry = dashboardEntry;
  try {
    sessionStorage.setItem(dashboardEntryStorageKey, JSON.stringify(dashboardEntry));
  } catch (error) {
    // Session storage is just a convenience for refreshes; navigation still works without it.
  }
}

function normalizeMode(mode) {
  return String(mode || "LIVE").toUpperCase() === "DEV" ? "DEV" : "LIVE";
}

function renderTotalBugsDashboardPanel(dashboard, position) {
  if (position === "r1c2" && dashboard.view === "trend") {
    return renderLiveDevOpenBugsPanel(dashboard, position);
  }

  if (position === "r1c2" && dashboard.view === "snapshot") {
    return renderLiveDevOpenBugsSnapshotPanel(dashboard, position);
  }

  if (position === "r2c1") {
    return renderCreatedResolvedPanel(dashboard, position);
  }

  if (position === "r2c2") {
    return renderLivePriorityPanel(dashboard, position);
  }

  const totalBugCount = dashboard.totalBugCount;
  const badge = renderBugCountBadge(totalBugCount, dashboard.jiraIssueSearchUrl, "Total Bugs");

  return `
    <article class="bug-chart-panel">
      <div class="bug-chart-header">
        <h2>${escapeHtml(dashboard.chartTitle || "Total Open Bugs")}</h2>
        ${badge}
      </div>
      ${dashboard.view === "snapshot" ? renderSnapshotDashboard(dashboard) : renderLineChart(dashboard.dataPoints, dashboard)}
    </article>
  `;
}

const priorityBuckets = [
  { key: "none", label: "None", className: "none" },
  { key: "p3", label: "P3", className: "p3" },
  { key: "p2", label: "P2", className: "p2" },
  { key: "p1", label: "P1", className: "p1" },
  { key: "p0", label: "P0", className: "p0" },
];
function getDashboardPriorityBuckets(dashboard = {}) {
  return Array.isArray(dashboard.priorityBuckets) && dashboard.priorityBuckets.length
    ? dashboard.priorityBuckets.map((bucket) => ({
      ...bucket,
      className: bucket.className || bucket.key,
    }))
    : priorityBuckets;
}
const bugRiskGroupBuckets = [
  { key: "critical", label: "P0 + P1", className: "p0" },
  { key: "nonCritical", label: "P2 + P3", className: "p2" },
];
function getBugRiskGroupBuckets(dashboard = {}) {
  return dashboard.bugRiskGroups ? [
    { key: "critical", label: dashboard.bugRiskGroups.criticalLabel, className: "p0" },
    { key: "nonCritical", label: dashboard.bugRiskGroups.nonCriticalLabel, className: "p2" },
  ] : bugRiskGroupBuckets;
}
const bugRiskPriorityBuckets = [
  { key: "p0", label: "P0", className: "p0" },
  { key: "p1", label: "P1", className: "p1" },
  { key: "p2", label: "P2", className: "p2" },
  { key: "p3", label: "P3", className: "p3" },
];
const hotspotPriorityBuckets = [
  { key: "p0", label: "P0", className: "p0" },
  { key: "p1", label: "P1", className: "p1" },
  { key: "p2", label: "P2", className: "p2" },
  { key: "p3", label: "P3", className: "p3" },
];
const ageBuckets = [
  { key: "d180Plus", label: "180d+", className: "age-180-plus" },
  { key: "d90To180", label: "90-180d", className: "age-90-180" },
  { key: "d30To90", label: "30-90d", className: "age-30-90" },
  { key: "lt30", label: "<30d", className: "age-lt-30" },
];
const priorityAgeBuckets = [
  { key: "lt30", label: "<30d", className: "age-lt-30" },
  { key: "d30To90", label: "30-90d", className: "age-30-90" },
  { key: "d90To180", label: "90-180d", className: "age-90-180" },
  { key: "d180Plus", label: "180d+", className: "age-180-plus" },
];
const priorityAgePriorities = [
  { key: "p0", label: "P0 / Blocker", shortLabel: "P0", className: "p0" },
  { key: "p1", label: "P1 / Critical", shortLabel: "P1", className: "p1" },
  { key: "p2", label: "P2 / Major", shortLabel: "P2", className: "p2" },
  { key: "p3", label: "P3 / Minor", shortLabel: "P3", className: "p3" },
];
function getPriorityAgePriorities(dashboardOrKpiId) {
  const kpiId = typeof dashboardOrKpiId === "string" ? dashboardOrKpiId : dashboardOrKpiId?.kpiId;
  const configured = typeof dashboardOrKpiId === "object"
    && Array.isArray(dashboardOrKpiId?.priorityAgePriorities)
    && dashboardOrKpiId.priorityAgePriorities.length
    ? dashboardOrKpiId.priorityAgePriorities.map((priority) => ({
      ...priority,
      shortLabel: priority.shortLabel || priority.label,
      className: priority.className || priority.key,
    }))
    : priorityAgePriorities;
  return kpiId === "critical_aging"
    ? configured.filter((priority) => ["p0", "blocker", "p1"].includes(priority.key))
    : configured;
}
const cyclePriorityBuckets = [
  { key: "p0", label: "P0", className: "p0" },
  { key: "p1", label: "P1", className: "p1" },
  { key: "p2", label: "P2", className: "p2" },
  { key: "p3", label: "P3", className: "p3" },
];
function getCyclePriorityBuckets(dashboard = {}) {
  return Array.isArray(dashboard.cyclePriorityBuckets) && dashboard.cyclePriorityBuckets.length
    ? dashboard.cyclePriorityBuckets.map((bucket) => ({
      ...bucket,
      className: bucket.className || bucket.key,
    }))
    : cyclePriorityBuckets;
}

function getHotspotPriorityBuckets(dashboard = {}) {
  return getDashboardPriorityBuckets(dashboard).filter((bucket) => bucket.key !== "none");
}
const leakagePriorityBuckets = [
  { key: "p0", label: "P0", className: "p0" },
  { key: "p1", label: "P1", className: "p1" },
  { key: "p2", label: "P2", className: "p2" },
  { key: "p3", label: "P3", className: "p3" },
];
function getLeakagePriorityBuckets(dashboard = {}) {
  return Array.isArray(dashboard.priorityBuckets) && dashboard.priorityBuckets.length
    ? dashboard.priorityBuckets.map((bucket) => ({
      ...bucket,
      className: bucket.className || bucket.key,
    }))
    : leakagePriorityBuckets;
}
const leakageAgeBuckets = [
  { key: "lt3", label: "<3d" },
  { key: "d3To7", label: "3d-7d" },
  { key: "d7To30", label: "7d-30d" },
  { key: "gt30", label: ">30d" },
];
const playerFacingPriorityBuckets = leakagePriorityBuckets;
const playerFacingAgeBuckets = leakageAgeBuckets;

function renderLeakageReleaseSelector(dashboard) {
  const options = Array.isArray(dashboard.releaseOptions) ? dashboard.releaseOptions : [];
  const selectedName = dashboard.selectedRelease?.name || state.dashboardOptions.leakageRelease || "";

  return `
    <section class="leakage-release-selector">
      <label>
        <span class="control-label">Release</span>
        <select data-action="set-leakage-release" ${options.length ? "" : "disabled"}>
          ${options.map((release) => `
            <option value="${escapeHtml(release.name)}" ${release.name === selectedName ? "selected" : ""}>
              ${escapeHtml(`${release.name} - ${formatDateOnly(release.releaseDate)}`)}
            </option>
          `).join("")}
        </select>
      </label>
    </section>
  `;
}

function renderLeakageDistributionPanel(dashboard, position) {
  const snapshot = dashboard.view === "snapshot"
    ? dashboard.leakageSnapshot
    : dashboard.leakageSnapshots?.at(-1);
  const total = Array.isArray(snapshot?.issues) ? snapshot.issues.length : null;
  const priorityBuckets = getLeakagePriorityBuckets(dashboard);

  return `
    <article class="bug-chart-panel">
      <div class="bug-chart-header">
        <h2>${escapeHtml("Leakage Distribution")}</h2>
        <div class="chart-header-actions">
          ${priorityBuckets.map((bucket) => renderChartLegendPill(bucket.className, bucket.label)).join("")}
          ${Number.isFinite(total) ? `<span class="chart-total-pill">${formatNumber(total)} bugs</span>` : ""}
        </div>
      </div>
      ${renderLeakageSampleNote(dashboard)}
      ${dashboard.view === "snapshot" ? renderLeakageDistributionSnapshot(dashboard) : renderLeakageDistributionTrend(dashboard)}
    </article>
  `;
}

function renderLeakageSampleNote(dashboard) {
  if (dashboard.sampleSufficient !== false || !Number.isFinite(Number(dashboard.minimumSampleSize))) {
    return "";
  }

  return `
    <p class="chart-sample-note">
      Insufficient sample for health rating: ${formatNumber(Number(dashboard.denominatorCount) || 0)} known defects; minimum required is ${formatNumber(dashboard.minimumSampleSize)}. The chart still shows the available release data.
    </p>
  `;
}

function renderLeakageDistributionSnapshot(dashboard) {
  const snapshot = dashboard.leakageSnapshot || {};

  if (!snapshot.available) {
    return renderNoSnapshotMessage(dashboard);
  }

  return renderLeakagePriorityPieChart(snapshot, dashboard);
}

function renderLeakageDistributionTrend(dashboard) {
  const snapshot = dashboard.leakageSnapshots?.at(-1) || {};
  if (!snapshot.date) {
    return `<div class="empty-chart"></div>`;
  }

  return `
    <p class="chart-subtitle">${escapeHtml(dashboard.mode === "DEV"
      ? `Shows when bugs were identified after ${dashboard.selectedRelease?.name || "the selected release"} entered release testing.`
      : `Shows when leaks were identified after ${dashboard.selectedRelease?.name || "the selected release"} went live.`)}</p>
    ${renderLeakageAgeBucketChart(snapshot, dashboard.selectedRelease, getLeakagePriorityBuckets(dashboard))}
  `;
}

function renderLeakageRatePanel(dashboard, position) {
  const snapshot = dashboard.view === "snapshot"
    ? dashboard.leakageSnapshot
    : dashboard.leakageSnapshots?.at(-1);
  const rate = getLeakageRate(snapshot);

  return `
    <article class="bug-chart-panel">
      <div class="bug-chart-header">
        <h2>${escapeHtml("Leakage Rate")}</h2>
        <div class="chart-header-actions">
          ${Number.isFinite(rate) ? `<span class="chart-total-pill">${formatPercent(rate)}</span>` : ""}
        </div>
      </div>
      ${renderLeakageSampleNote(dashboard)}
      ${dashboard.view === "snapshot" ? renderLeakageRateSnapshot(dashboard) : renderLeakageRateTrend(dashboard)}
    </article>
  `;
}

function renderLeakageRateSnapshot(dashboard) {
  const snapshot = dashboard.leakageSnapshot || {};
  const rate = getLeakageRate(snapshot);

  if (!snapshot.available) {
    return renderNoSnapshotMessage(dashboard);
  }

  if (!Number.isFinite(rate)) {
    return renderEmptyChartMessage("No known defects at release");
  }

  return `
    <div class="snapshot-panel">
      <span class="snapshot-label">Snapshot for ${escapeHtml(formatDateOnly(dashboard.snapshotDate))}</span>
      <strong>${formatPercent(rate)}</strong>
      <span class="snapshot-caption">${formatNumber(getLeakageNumerator(snapshot))} leaked of ${formatNumber(snapshot.denominatorCount)} known at ${dashboard.mode === "DEV" ? "lockdown" : "release"}</span>
    </div>
  `;
}

function renderLeakageRateTrend(dashboard) {
  const points = (dashboard.leakageSnapshots || []).map((snapshot) => ({
    date: snapshot.date,
    value: getLeakageRate(snapshot),
    numerator: getLeakageNumerator(snapshot),
    denominator: Number(snapshot.denominatorCount),
  }));
  const maxRate = Math.max(100, ...points.map((point) => Number(point.value)).filter(Number.isFinite));
  const yStep = maxRate > 100 ? niceChartStep(maxRate / 5) : 20;
  const yMax = Math.max(100, Math.ceil(maxRate / yStep) * yStep);

  return renderAmberMetricLineChart(points, dashboard, {
    ariaLabel: "Leakage rate trend",
    showReleaseOverlay: true,
    yMax,
    yStep,
    axisFormatter: formatPercentAxis,
    tooltipWidth: 236,
    tooltipHeight: 62,
    tooltipLines: (point) => [
      `Leakage rate: ${formatPercent(point.value)}`,
      `${formatNumber(point.numerator)} leaked of ${formatNumber(point.denominator)}`,
    ],
  });
}

function renderLeakagePriorityPieChart(snapshot, dashboard = {}) {
  const priorityBuckets = getLeakagePriorityBuckets(dashboard);
  const counts = getLeakagePriorityCounts(snapshot.issues || [], priorityBuckets);
  const total = priorityBuckets
    .map((bucket) => counts[bucket.key])
    .reduce((sum, value) => sum + value, 0);

  if (!total) {
    return renderEmptyChartMessage("No leakage candidates for this release/date");
  }

  const radius = 88;
  const circumference = 2 * Math.PI * radius;
  let offset = 0;
  const slices = priorityBuckets.map((bucket) => {
    const value = counts[bucket.key] || 0;
    const length = (value / total) * circumference;
    const sliceOffset = offset;
    offset += length;
    return { bucket, value, length, offset: sliceOffset };
  }).filter((slice) => slice.value > 0);

  return `
    <div class="snapshot-pie-panel leakage-pie-panel">
      <svg class="snapshot-pie-chart leakage-pie-chart" viewBox="0 0 260 260" role="img" aria-label="Leakage distribution by priority">
        <circle class="snapshot-pie-track" cx="130" cy="130" r="${radius}"></circle>
        ${slices.map((slice) => `
          <circle
            class="snapshot-pie-slice snapshot-pie-priority-${escapeHtml(slice.bucket.className)}"
            cx="130"
            cy="130"
            r="${radius}"
            stroke-dasharray="${round(slice.length)} ${round(circumference - slice.length)}"
            stroke-dashoffset="${round(-slice.offset)}"
            transform="rotate(-90 130 130)"
          >
            <title>${escapeHtml(`${slice.bucket.label}: ${formatNumber(slice.value)} issues`)}</title>
          </circle>
        `).join("")}
        ${slices.map((slice) => {
          const progress = (slice.offset + slice.length / 2) / circumference;
          const position = getPieLabelPosition(progress);
          return renderSnapshotPieLabel(position, slice.value, slice.value / total);
        }).join("")}
      </svg>
    </div>
  `;
}

function renderLeakageAgeBucketChart(snapshot, selectedRelease, priorityBuckets = leakagePriorityBuckets) {
  const anchorDate = selectedRelease?.anchorDate || selectedRelease?.releaseDate;
  const counts = getLeakageAgeBucketPriorityCounts(snapshot.issues || [], anchorDate, priorityBuckets);
  const totals = leakageAgeBuckets.map((bucket) => getLeakageBucketTotal(counts[bucket.key], priorityBuckets));
  const maxTotal = Math.max(...totals, 1);

  return `
    <div class="leakage-age-bucket-chart" role="img" aria-label="Leakage timing distribution by priority">
      ${leakageAgeBuckets.map((bucket, index) => {
        const bucketCounts = counts[bucket.key] || {};
        const total = totals[index];
        const height = Math.max(total > 0 ? 8 : 2, (total / maxTotal) * 220);
        return `
          <div class="leakage-age-column">
            <strong>${formatNumber(total)}</strong>
            <div class="leakage-age-stack" style="height: ${round(height)}px">
              ${priorityBuckets.map((priority) => {
                const value = bucketCounts[priority.key] || 0;
                const segmentHeight = total ? (value / total) * 100 : 0;
                return `
                  <span
                    class="leakage-age-segment leakage-age-segment-${escapeHtml(priority.className)}"
                    style="height: ${round(segmentHeight)}%"
                    title="${escapeHtml(`${bucket.label} / ${priority.label}: ${formatNumber(value)} issues`)}"
                  ></span>
                `;
              }).join("")}
            </div>
            <small>${escapeHtml(bucket.label)}</small>
          </div>
        `;
      }).join("")}
    </div>
  `;
}

function getLeakagePriorityCounts(issues, priorityBuckets = leakagePriorityBuckets) {
  const counts = Object.fromEntries(priorityBuckets.map((bucket) => [bucket.key, 0]));
  for (const issue of issues || []) {
    const priority = String(issue.priority || "").toLowerCase();
    if (Object.hasOwn(counts, priority)) {
      counts[priority] += 1;
    }
  }
  return counts;
}

function getLeakageAgeBucketPriorityCounts(issues, releaseDate, priorityBuckets = leakagePriorityBuckets) {
  const counts = Object.fromEntries(leakageAgeBuckets.map((bucket) => [
    bucket.key,
    Object.fromEntries(priorityBuckets.map((priority) => [priority.key, 0])),
  ]));
  const releaseMs = parseDateOnly(releaseDate).getTime();
  if (!Number.isFinite(releaseMs)) {
    return counts;
  }

  for (const issue of issues || []) {
    const createdMs = parseDateOnly(issue.createdDate).getTime();
    const priority = String(issue.priority || "").toLowerCase();
    if (!Number.isFinite(createdMs) || !Object.hasOwn(counts.lt3, priority)) {
      continue;
    }

    const ageDays = Math.max(0, Math.floor((createdMs - releaseMs) / dayMs()));
    const bucketKey = getLeakageAgeBucketKey(ageDays);
    counts[bucketKey][priority] += 1;
  }

  return counts;
}

function getLeakageAgeBucketKey(ageDays) {
  if (ageDays < 3) return "lt3";
  if (ageDays < 7) return "d3To7";
  if (ageDays <= 30) return "d7To30";
  return "gt30";
}

function getLeakageBucketTotal(bucketCounts = {}, priorityBuckets = leakagePriorityBuckets) {
  return priorityBuckets
    .map((priority) => Number(bucketCounts[priority.key]) || 0)
    .reduce((sum, value) => sum + value, 0);
}

function getLeakageNumerator(snapshot) {
  return Array.isArray(snapshot?.issues) ? snapshot.issues.length : 0;
}

function getLeakageRate(snapshot) {
  const denominator = Number(snapshot?.denominatorCount);
  if (!Number.isFinite(denominator) || denominator <= 0) {
    return null;
  }

  return (getLeakageNumerator(snapshot) / denominator) * 100;
}

function renderPlayerFacingSharePanel(dashboard, position) {
  const point = dashboard.view === "snapshot"
    ? dashboard.playerFacingSnapshot
    : dashboard.playerFacingDataPoints?.at(-1);
  const share = getPlayerFacingShare(point);

  return `
    <article class="bug-chart-panel">
      <div class="bug-chart-header">
        <h2>${escapeHtml("Player-Facing Share")}</h2>
        <div class="chart-header-actions">
          ${Number.isFinite(share) ? `<span class="chart-total-pill">${formatPercent(share)}</span>` : ""}
        </div>
      </div>
      ${dashboard.view === "snapshot" ? renderPlayerFacingShareSnapshot(dashboard) : renderPlayerFacingShareTrend(dashboard)}
    </article>
  `;
}

function renderPlayerFacingBreakdownPanel(dashboard, position) {
  const point = dashboard.view === "snapshot"
    ? dashboard.playerFacingSnapshot
    : dashboard.playerFacingDataPoints?.at(-1);
  const counts = getPlayerFacingSnapshotCounts(point);

  return `
    <article class="bug-chart-panel">
      <div class="bug-chart-header">
        <h2>${escapeHtml("Aging & Priority Breakdown")}</h2>
        <div class="chart-header-actions">
          ${playerFacingPriorityBuckets.map((bucket) => renderChartLegendPill(bucket.className, bucket.label)).join("")}
          ${Number.isFinite(counts.playerFacingOpen) ? `<span class="chart-total-pill">${formatNumber(counts.playerFacingOpen)} bugs</span>` : ""}
        </div>
      </div>
      ${dashboard.view === "snapshot" ? renderPlayerFacingBreakdownSnapshot(dashboard) : renderPlayerFacingPriorityTrend(dashboard)}
    </article>
  `;
}

function renderPlayerFacingShareSnapshot(dashboard) {
  const snapshot = dashboard.playerFacingSnapshot || {};
  const counts = getPlayerFacingSnapshotCounts(snapshot);
  const share = getPlayerFacingShare(snapshot);

  if (!snapshot.available) {
    return renderNoSnapshotMessage(dashboard);
  }

  if (!Number.isFinite(share)) {
    return renderEmptyChartMessage("No open LIVE bugs on this date");
  }

  return `
    <div class="snapshot-panel">
      <span class="snapshot-label">Snapshot for ${escapeHtml(formatDateOnly(dashboard.snapshotDate))}</span>
      <strong>${formatPercent(share)}</strong>
      <span class="snapshot-caption">${formatNumber(counts.playerFacingOpen)} player-facing of ${formatNumber(counts.totalOpen)} open LIVE bugs</span>
    </div>
  `;
}

function renderPlayerFacingShareTrend(dashboard) {
  const points = (dashboard.playerFacingDataPoints || []).map((snapshot) => {
    const counts = getPlayerFacingSnapshotCounts(snapshot);
    const value = Number.isFinite(counts.totalOpen) && counts.totalOpen > 0
      ? (counts.playerFacingOpen / counts.totalOpen) * 100
      : null;
    return {
      date: snapshot.date,
      value,
      numerator: counts.playerFacingOpen,
      denominator: counts.totalOpen,
    };
  });

  return renderAmberMetricLineChart(points, dashboard, {
    ariaLabel: "Player-facing share trend",
    axisFormatter: formatPercentAxis,
    tooltipWidth: 274,
    tooltipHeight: 62,
    tooltipLines: (point) => [
      `Player-facing share: ${formatPercent(point.value)}`,
      `${formatNumber(point.numerator)} player-facing of ${formatNumber(point.denominator)}`,
    ],
    showReleaseOverlay: true,
    yStep: 20,
    yMax: 100,
  });
}

function renderPlayerFacingBreakdownSnapshot(dashboard) {
  const snapshot = dashboard.playerFacingSnapshot || {};
  const counts = getPlayerFacingSnapshotCounts(snapshot);

  if (!snapshot.available) {
    return renderNoSnapshotMessage(dashboard);
  }

  if (!counts.playerFacingOpen) {
    return renderEmptyChartMessage("No player-facing bugs on this date");
  }

  return renderPlayerFacingAgeBucketChart(snapshot, dashboard.snapshotDate);
}

function renderPlayerFacingAgeBucketChart(snapshot, snapshotDate) {
  const counts = getPlayerFacingAgeBucketPriorityCounts(snapshot, snapshotDate);
  const totals = playerFacingAgeBuckets.map((bucket) => getLeakageBucketTotal(counts[bucket.key]));
  const maxTotal = Math.max(...totals, 1);

  return `
    <div class="leakage-age-bucket-chart" role="img" aria-label="Player-facing age distribution by priority">
      ${playerFacingAgeBuckets.map((bucket, index) => {
        const bucketCounts = counts[bucket.key] || {};
        const total = totals[index];
        const height = Math.max(total > 0 ? 8 : 2, (total / maxTotal) * 220);
        const tooltip = [
          `${bucket.label}: ${formatNumber(total)} issues`,
          ...playerFacingPriorityBuckets.map((priority) => `${priority.label}: ${formatNumber(bucketCounts[priority.key] || 0)}`),
        ].join("\n");

        return `
          <div class="leakage-age-column" title="${escapeHtml(tooltip)}">
            <strong>${formatNumber(total)}</strong>
            <div class="leakage-age-stack" style="height: ${round(height)}px">
              ${playerFacingPriorityBuckets.map((priority) => {
                const value = bucketCounts[priority.key] || 0;
                const segmentHeight = total ? (value / total) * 100 : 0;
                return `
                  <span
                    class="leakage-age-segment leakage-age-segment-${escapeHtml(priority.className)}"
                    style="height: ${round(segmentHeight)}%"
                  ></span>
                `;
              }).join("")}
            </div>
            <small>${escapeHtml(bucket.label)}</small>
          </div>
        `;
      }).join("")}
    </div>
  `;
}

function renderPlayerFacingPriorityTrend(dashboard) {
  const points = (dashboard.playerFacingDataPoints || []).map(getPlayerFacingPriorityPoint);
  return renderPlayerFacingPriorityStackedAreaChart(points, dashboard);
}

function renderPlayerFacingPriorityStackedAreaChart(points, dashboard = {}) {
  const buckets = playerFacingPriorityBuckets;
  const normalizedPoints = (points || [])
    .map((point) => ({
      date: point.date,
      averageAgeDays: Number(point.averageAgeDays),
      ...Object.fromEntries(buckets.map((bucket) => [bucket.key, Number(point[bucket.key])])),
    }))
    .filter((point) => (
      /^\d{4}-\d{2}-\d{2}$/.test(String(point.date))
      && buckets.every((bucket) => Number.isFinite(point[bucket.key]))
    ));

  if (!normalizedPoints.length) {
    return `<div class="empty-chart"></div>`;
  }

  const width = 920;
  const height = 380;
  const showReleaseOverlay = (
    dashboard.view === "trend"
    && state.dashboardOptions.releaseOverlay === "yes"
    && Array.isArray(dashboard.releaseMarkers)
    && dashboard.releaseMarkers.length > 0
  );
  const padding = {
    top: showReleaseOverlay ? 48 : 22,
    right: 26,
    bottom: 48,
    left: 58,
  };
  const plotWidth = width - padding.left - padding.right;
  const plotHeight = height - padding.top - padding.bottom;
  const rangeStart = parseDateOnly(dashboard.rangeStartDate || normalizedPoints[0].date);
  const rangeEnd = parseDateOnly(dashboard.rangeEndDate || normalizedPoints.at(-1).date);
  const startMs = rangeStart.getTime();
  const endMs = Math.max(startMs + dayMs(), rangeEnd.getTime());
  const maxValue = Math.max(...normalizedPoints.map((point) => getBucketTotal(point, buckets)), 1);
  const yStep = niceChartStep(maxValue / 6);
  const yMax = Math.max(yStep, Math.ceil(maxValue / yStep) * yStep);
  const yTicks = [];

  for (let value = 0; value <= yMax; value += yStep) {
    yTicks.push(value);
  }

  const coordinates = normalizedPoints.map((point) => {
    const dateMs = parseDateOnly(point.date).getTime();
    const ratio = Math.min(1, Math.max(0, (dateMs - startMs) / (endMs - startMs)));
    const x = padding.left + ratio * plotWidth;
    let cumulative = 0;
    const layers = {};

    for (const bucket of buckets) {
      const bottom = cumulative;
      cumulative += point[bucket.key];
      layers[bucket.key] = {
        bottomY: padding.top + (1 - bottom / yMax) * plotHeight,
        topY: padding.top + (1 - cumulative / yMax) * plotHeight,
      };
    }

    return { ...point, x, total: cumulative, layers };
  });
  const baselineY = padding.top + plotHeight;
  const grid = yTicks.map((value) => {
    const y = padding.top + (1 - value / yMax) * plotHeight;
    return `
      <line class="chart-grid-line" x1="${padding.left}" y1="${round(y)}" x2="${width - padding.right}" y2="${round(y)}"></line>
      <text class="chart-axis-label" x="${padding.left - 12}" y="${round(y + 4)}" text-anchor="end">${formatNumber(value)}</text>
    `;
  }).join("");
  const monthTicks = buildMonthTicks(rangeStart, rangeEnd).map((tick) => {
    const ratio = Math.min(1, Math.max(0, (tick.getTime() - startMs) / (endMs - startMs)));
    const x = padding.left + ratio * plotWidth;
    return `<text class="chart-axis-label" x="${round(x)}" y="${height - 16}" text-anchor="middle">${formatMonth(tick)}</text>`;
  }).join("");
  const releaseOverlay = showReleaseOverlay
    ? renderReleaseOverlay(dashboard.releaseMarkers, {
      width,
      padding,
      plotWidth,
      baselineY,
      startMs,
      endMs,
    })
    : "";
  const areas = buckets.map((bucket) => {
    const upper = coordinates.map((point) => `${round(point.x)},${round(point.layers[bucket.key].topY)}`).join(" ");
    const lower = [...coordinates].reverse().map((point) => `${round(point.x)},${round(point.layers[bucket.key].bottomY)}`).join(" ");
    return `<polygon class="chart-priority-area chart-priority-area-${escapeHtml(bucket.className)}" points="${upper} ${lower}"></polygon>`;
  }).join("");
  const lines = buckets.map((bucket) => {
    const line = coordinates.map((point) => `${round(point.x)},${round(point.layers[bucket.key].topY)}`).join(" ");
    return `<polyline class="chart-priority-line chart-priority-line-${escapeHtml(bucket.className)}" points="${line}"></polyline>`;
  }).join("");
  const topBucket = buckets.at(-1).key;
  const hoverPoints = coordinates.map((point, index) => {
    const previousX = index === 0 ? padding.left : (coordinates[index - 1].x + point.x) / 2;
    const nextX = index === coordinates.length - 1 ? width - padding.right : (point.x + coordinates[index + 1].x) / 2;
    const hitX = Math.max(padding.left, previousX);
    const hitWidth = Math.max(10, Math.min(width - padding.right, nextX) - hitX);
    const tooltipWidth = 268;
    const tooltipHeight = 124;
    const tooltipX = Math.min(width - padding.right - tooltipWidth, Math.max(padding.left, point.x - tooltipWidth / 2));
    const tooltipY = Math.max(padding.top + 4, point.layers[topBucket].topY - tooltipHeight - 14);

    return `
      <g class="chart-hover-point">
        <rect class="chart-hitbox" x="${round(hitX)}" y="${padding.top}" width="${round(hitWidth)}" height="${plotHeight}"></rect>
        <circle class="chart-marker chart-marker-${escapeHtml(buckets.at(-1).className)}" cx="${round(point.x)}" cy="${round(point.layers[topBucket].topY)}" r="5"></circle>
        <g class="chart-tooltip" transform="translate(${round(tooltipX)} ${round(tooltipY)})">
          <rect width="${tooltipWidth}" height="${tooltipHeight}" rx="8"></rect>
          <text class="chart-tooltip-date" x="12" y="17">${escapeHtml(formatTooltipDate(point.date))}</text>
          ${buckets.map((bucket, bucketIndex) => (
            `<text class="chart-tooltip-count" x="12" y="${34 + bucketIndex * 15}">${escapeHtml(bucket.label)}: ${formatNumber(point[bucket.key])}</text>`
          )).join("")}
          <text class="chart-tooltip-count" x="12" y="94">Total: ${formatNumber(point.total)}</text>
          <text class="chart-tooltip-count" x="12" y="109">Average age: ${formatDays(point.averageAgeDays)}</text>
        </g>
      </g>
    `;
  }).join("");

  return `
    <svg class="line-chart player-facing-priority-chart" viewBox="0 0 ${width} ${height}" role="img" aria-label="Player-facing bugs by priority trend">
      ${grid}
      <line class="chart-axis" x1="${padding.left}" y1="${baselineY}" x2="${width - padding.right}" y2="${baselineY}"></line>
      ${areas}
      ${releaseOverlay}
      ${lines}
      ${monthTicks}
      ${hoverPoints}
    </svg>
  `;
}

function getPlayerFacingShare(snapshot) {
  const counts = getPlayerFacingSnapshotCounts(snapshot);
  if (!Number.isFinite(counts.totalOpen) || counts.totalOpen <= 0) {
    return null;
  }

  return (counts.playerFacingOpen / counts.totalOpen) * 100;
}

function getPlayerFacingSnapshotCounts(snapshot) {
  if (!snapshot) {
    return { totalOpen: null, playerFacingOpen: null };
  }

  const totalOpen = Number(snapshot.totalOpen);
  const playerFacingOpen = Number(snapshot.playerFacingOpen);
  if (Number.isFinite(totalOpen) && Number.isFinite(playerFacingOpen)) {
    return {
      totalOpen: Math.max(0, Math.round(totalOpen)),
      playerFacingOpen: Math.max(0, Math.round(playerFacingOpen)),
    };
  }

  const issues = Array.isArray(snapshot.issues) ? snapshot.issues : [];
  return {
    totalOpen: issues.length,
    playerFacingOpen: getPlayerFacingIssues(snapshot).length,
  };
}

function getPlayerFacingIssues(snapshot) {
  const issues = Array.isArray(snapshot?.issues) ? snapshot.issues : [];
  return issues.filter(isPlayerFacingIssue);
}

function isPlayerFacingIssue(issue) {
  if (issue?.playerFacing === true) {
    return true;
  }

  const labels = Array.isArray(issue?.labels) ? issue.labels : [];
  return labels.some((label) => ["cs", "cs-cm", "cs-sm", "cscm"].includes(String(label || "").trim().toLowerCase()));
}

function getPlayerFacingPriorityPoint(snapshot = {}) {
  const compactCounts = snapshot.priorityCounts && typeof snapshot.priorityCounts === "object"
    ? snapshot.priorityCounts
    : null;
  const counts = compactCounts
    ? Object.fromEntries(playerFacingPriorityBuckets.map((bucket) => [bucket.key, Math.max(0, Math.round(Number(compactCounts[bucket.key]) || 0))]))
    : getPlayerFacingPriorityCounts(getPlayerFacingIssues(snapshot));

  return {
    date: snapshot.date,
    ...counts,
    averageAgeDays: Number.isFinite(Number(snapshot.averageAgeDays))
      ? Number(snapshot.averageAgeDays)
      : getAveragePlayerFacingAgeDays(getPlayerFacingIssues(snapshot), snapshot.date),
  };
}

function getPlayerFacingPriorityCounts(issues) {
  const counts = Object.fromEntries(playerFacingPriorityBuckets.map((bucket) => [bucket.key, 0]));
  for (const issue of issues || []) {
    const priority = String(issue.priority || "").toLowerCase();
    if (Object.hasOwn(counts, priority)) {
      counts[priority] += 1;
    }
  }
  return counts;
}

function getPlayerFacingAgeBucketPriorityCounts(snapshot, snapshotDate) {
  if (snapshot?.ageBuckets && typeof snapshot.ageBuckets === "object") {
    return Object.fromEntries(playerFacingAgeBuckets.map((bucket) => [
      bucket.key,
      Object.fromEntries(playerFacingPriorityBuckets.map((priority) => [
        priority.key,
        Math.max(0, Math.round(Number(snapshot.ageBuckets?.[bucket.key]?.[priority.key]) || 0)),
      ])),
    ]));
  }

  const counts = Object.fromEntries(playerFacingAgeBuckets.map((bucket) => [
    bucket.key,
    Object.fromEntries(playerFacingPriorityBuckets.map((priority) => [priority.key, 0])),
  ]));
  const snapshotMs = parseDateOnly(snapshotDate || snapshot?.date).getTime();

  for (const issue of getPlayerFacingIssues(snapshot)) {
    const createdMs = parseDateOnly(issue.createdDate).getTime();
    const priority = String(issue.priority || "").toLowerCase();
    if (!Number.isFinite(createdMs) || !Number.isFinite(snapshotMs) || !Object.hasOwn(counts.lt3, priority)) {
      continue;
    }

    const ageDays = Math.max(0, Math.floor((snapshotMs - createdMs) / dayMs()));
    const bucketKey = getPlayerFacingAgeBucketKey(ageDays);
    counts[bucketKey][priority] += 1;
  }

  return counts;
}

function getPlayerFacingAgeBucketKey(ageDays) {
  if (ageDays < 3) return "lt3";
  if (ageDays < 7) return "d3To7";
  if (ageDays <= 30) return "d7To30";
  return "gt30";
}

function getAveragePlayerFacingAgeDays(issues, snapshotDate) {
  const snapshotMs = parseDateOnly(snapshotDate).getTime();
  const ages = (issues || [])
    .map((issue) => {
      const createdMs = parseDateOnly(issue.createdDate).getTime();
      return Number.isFinite(snapshotMs) && Number.isFinite(createdMs)
        ? Math.max(0, Math.floor((snapshotMs - createdMs) / dayMs()))
        : null;
    })
    .filter((value) => value !== null);

  if (!ages.length) {
    return null;
  }

  return ages.reduce((sum, value) => sum + value, 0) / ages.length;
}

function renderFixQualityRatePanel(dashboard, position) {
  const panelView = dashboard.view === "snapshot" ? "snapshot" : "trend";
  const latestPoint = panelView === "snapshot"
    ? dashboard.fixQualitySnapshot
    : dashboard.fixQualityDataPoints?.filter((point) => hasMetricValue(point.reopenedRatePct)).at(-1);
  const rate = hasMetricValue(latestPoint?.reopenedRatePct) ? Number(latestPoint.reopenedRatePct) : null;

  return `
    <article class="bug-chart-panel">
      <div class="bug-chart-header">
        <h2>${escapeHtml("Daily re-opened defects rate")}</h2>
        <div class="chart-header-actions">
          ${Number.isFinite(rate) ? `<span class="chart-total-pill">${formatPercent(rate)}</span>` : ""}
        </div>
      </div>
      ${panelView === "snapshot" ? renderFixQualityRateSnapshot(dashboard) : renderFixQualityRateChart(dashboard.fixQualityDataPoints, dashboard)}
    </article>
  `;
}

function renderFixQualityTimePanel(dashboard, position) {
  const panelView = dashboard.view === "snapshot" ? "snapshot" : "trend";
  const latestPoint = panelView === "snapshot"
    ? dashboard.fixQualitySnapshot
    : dashboard.fixQualityDataPoints?.filter((point) => hasMetricValue(point.averageTimeToReopenHours)).at(-1);
  const value = hasMetricValue(latestPoint?.averageTimeToReopenHours) ? Number(latestPoint.averageTimeToReopenHours) : null;

  return `
    <article class="bug-chart-panel">
      <div class="bug-chart-header">
        <h2>${escapeHtml("Time to re-open")}</h2>
        <div class="chart-header-actions">
          ${Number.isFinite(value) ? `<span class="chart-total-pill">${formatDurationHours(value)} avg</span>` : ""}
        </div>
      </div>
      ${panelView === "snapshot" ? renderFixQualityTimeSnapshot(dashboard) : renderFixQualityTimeChart(dashboard.fixQualityDataPoints, dashboard)}
    </article>
  `;
}

function renderFixQualityRateSnapshot(dashboard) {
  const snapshot = dashboard.fixQualitySnapshot || {};

  if (!snapshot.available) {
    return renderNoSnapshotMessage(dashboard);
  }

  if (!Number(snapshot.closedCount)) {
    return `
      <div class="snapshot-panel empty-snapshot">
        <strong>No closures on this date</strong>
        <span>${escapeHtml(formatDateOnly(dashboard.snapshotDate))}</span>
      </div>
    `;
  }

  return `
    <div class="snapshot-panel fix-quality-snapshot">
      <span class="snapshot-label">Snapshot for ${escapeHtml(formatDateOnly(dashboard.snapshotDate))}</span>
      <strong>${formatPercent(snapshot.reopenedRatePct)}</strong>
      <span class="snapshot-caption">Reopened rate</span>
      <div class="snapshot-secondary-row">
        <span>Reopened: ${formatNumber(snapshot.reopenedCount)}</span>
        <span>Closed: ${formatNumber(snapshot.closedCount)}</span>
      </div>
    </div>
  `;
}

function renderFixQualityTimeSnapshot(dashboard) {
  const snapshot = dashboard.fixQualitySnapshot || {};

  if (!snapshot.available) {
    return renderNoSnapshotMessage(dashboard);
  }

  if (!Number(snapshot.reopenedIssuesAnalysedCount) || !Number.isFinite(Number(snapshot.averageTimeToReopenHours))) {
    return `
      <div class="snapshot-panel empty-snapshot">
        <strong>No reopened issues on this date</strong>
        <span>${escapeHtml(formatDateOnly(dashboard.snapshotDate))}</span>
      </div>
    `;
  }

  return `
    <div class="snapshot-panel fix-quality-snapshot">
      <span class="snapshot-label">Snapshot for ${escapeHtml(formatDateOnly(dashboard.snapshotDate))}</span>
      <strong>${escapeHtml(formatDurationHours(snapshot.averageTimeToReopenHours))}</strong>
      <span class="snapshot-caption">Average time between resolution and re-opening</span>
      <div class="snapshot-secondary-row">
        <span>Reopened issues analysed: ${formatNumber(snapshot.reopenedIssuesAnalysedCount)}</span>
      </div>
    </div>
  `;
}

function renderResolutionOutcomeBreakdownPanel(dashboard, position) {
  const point = dashboard.view === "snapshot"
    ? dashboard.resolutionOutcomeSnapshot
    : dashboard.resolutionOutcomeDataPoints?.at(-1);
  const total = getResolutionOutcomeTotal(point);

  return `
    <article class="bug-chart-panel">
      <div class="bug-chart-header">
        <h2>${escapeHtml("Resolution Breakdown")}</h2>
        <div class="chart-header-actions">
          ${getResolutionOutcomeBuckets(dashboard).map((bucket) => renderChartLegendPill(bucket.className, bucket.label)).join("")}
          ${Number.isFinite(total) ? `<span class="chart-total-pill">${formatNumber(total)} closed</span>` : ""}
        </div>
      </div>
      ${dashboard.view === "snapshot"
        ? renderResolutionOutcomeBreakdownSnapshot(dashboard)
        : renderResolutionOutcomeBreakdownTrend(dashboard.resolutionOutcomeDataPoints, dashboard)}
    </article>
  `;
}

function renderResolutionOutcomeRatioPanel(dashboard, position) {
  const point = dashboard.view === "snapshot"
    ? dashboard.resolutionOutcomeSnapshot
    : dashboard.resolutionOutcomeDataPoints?.filter((item) => Number.isFinite(getResolutionOutcomeRatio(item))).at(-1);
  const ratio = getResolutionOutcomeRatio(point);

  return `
    <article class="bug-chart-panel">
      <div class="bug-chart-header">
        <h2>${escapeHtml("Resolution Health Ratio")}</h2>
        <div class="chart-header-actions">
          ${Number.isFinite(ratio) ? `<span class="chart-total-pill">${formatPercent(ratio)}</span>` : ""}
        </div>
      </div>
      ${dashboard.view === "snapshot"
        ? renderResolutionOutcomeRatioSnapshot(dashboard)
        : renderResolutionOutcomeRatioTrend(dashboard.resolutionOutcomeDataPoints, dashboard)}
    </article>
  `;
}

function renderResolutionOutcomeBreakdownSnapshot(dashboard) {
  const snapshot = dashboard.resolutionOutcomeSnapshot || {};

  if (!snapshot.available) {
    return renderNoSnapshotMessage(dashboard);
  }

  return renderResolutionOutcomeBarChart(snapshot, getResolutionOutcomeBuckets(dashboard));
}

function renderResolutionOutcomeRatioSnapshot(dashboard) {
  const snapshot = dashboard.resolutionOutcomeSnapshot || {};
  const ratio = getResolutionOutcomeRatio(snapshot);
  const done = Number(snapshot.done) || 0;
  const total = getResolutionOutcomeTotal(snapshot);

  if (!snapshot.available) {
    return renderNoSnapshotMessage(dashboard);
  }

  if (!Number.isFinite(ratio)) {
    return renderEmptyChartMessage("No resolved bugs on this date");
  }

  return `
    <div class="snapshot-panel">
      <span class="snapshot-label">Snapshot for ${escapeHtml(formatDateOnly(dashboard.snapshotDate))}</span>
      <strong>${formatPercent(ratio)}</strong>
      <span class="snapshot-caption">${formatNumber(done)} done of ${formatNumber(total)} resolved</span>
    </div>
  `;
}

function renderResolutionOutcomeRatioTrend(points, dashboard) {
  const linePoints = (points || []).map((point) => {
    const total = getResolutionOutcomeTotal(point);
    const done = Number(point.done) || 0;
    const ratio = total > 0 ? (done / total) * 100 : null;
    return {
      date: point.date,
      value: ratio,
      done,
      total,
    };
  });

  return renderAmberMetricLineChart(linePoints, dashboard, {
    ariaLabel: "Resolution health ratio trend",
    axisFormatter: (value) => `${formatNumber(value)}%`,
    tooltipWidth: 240,
    tooltipHeight: 62,
    tooltipLines: (point) => [
      `Ratio: ${formatPercent(point.value)}`,
      `${formatNumber(point.done)} done of ${formatNumber(point.total)} resolved`,
    ],
    showReleaseOverlay: true,
    yStep: 20,
    yMax: 100,
  });
}

function renderResolutionOutcomeBarChart(snapshot, buckets) {
  const sortedBuckets = [...buckets].sort((left, right) => (
    (Number(snapshot[right.key]) || 0) - (Number(snapshot[left.key]) || 0)
    || left.label.localeCompare(right.label)
  ));
  const maxValue = Math.max(...sortedBuckets.map((bucket) => Number(snapshot[bucket.key]) || 0), 1);

  return `
    <div class="resolution-outcome-horizontal-chart" role="img" aria-label="Resolution breakdown snapshot">
      ${sortedBuckets.map((bucket) => {
        const value = Number(snapshot[bucket.key]) || 0;
        const width = value > 0 ? Math.max(2, (value / maxValue) * 100) : 0;

        return `
          <div class="resolution-outcome-row">
            <span class="resolution-outcome-label">${escapeHtml(bucket.label)}</span>
            <span class="resolution-outcome-track">
              <span class="resolution-outcome-bar bucket-bar-${escapeHtml(bucket.className)}" style="width: ${round(width)}%"></span>
            </span>
            <strong>${formatNumber(value)}</strong>
          </div>
        `;
      }).join("")}
    </div>
  `;
}

function renderResolutionOutcomeBreakdownTrend(points, dashboard = {}) {
  const buckets = getResolutionOutcomeBuckets(dashboard);
  const normalizedPoints = (points || [])
    .map((point) => ({
      date: point.date,
      ...Object.fromEntries(buckets.map((bucket) => [bucket.key, Number(point[bucket.key])])),
    }))
    .filter((point) => (
      /^\d{4}-\d{2}-\d{2}$/.test(String(point.date))
      && buckets.every((bucket) => Number.isFinite(point[bucket.key]))
    ));

  if (!normalizedPoints.length) {
    return `<div class="empty-chart"></div>`;
  }

  const width = 920;
  const height = 380;
  const showReleaseOverlay = (
    dashboard.view === "trend"
    && state.dashboardOptions.releaseOverlay === "yes"
    && Array.isArray(dashboard.releaseMarkers)
    && dashboard.releaseMarkers.length > 0
  );
  const padding = {
    top: showReleaseOverlay ? 48 : 22,
    right: 26,
    bottom: 48,
    left: 58,
  };
  const plotWidth = width - padding.left - padding.right;
  const plotHeight = height - padding.top - padding.bottom;
  const rangeStart = parseDateOnly(dashboard.rangeStartDate || normalizedPoints[0].date);
  const rangeEnd = parseDateOnly(dashboard.rangeEndDate || normalizedPoints.at(-1).date);
  const startMs = rangeStart.getTime();
  const endMs = Math.max(startMs + dayMs(), rangeEnd.getTime());
  const maxValue = Math.max(...normalizedPoints.map((point) => getResolutionOutcomeTotal(point)), 1);
  const yStep = niceChartStep(maxValue / 6);
  const yMax = Math.max(yStep, Math.ceil(maxValue / yStep) * yStep);
  const yTicks = [];

  for (let value = 0; value <= yMax; value += yStep) {
    yTicks.push(value);
  }

  const coordinates = normalizedPoints.map((point) => {
    const dateMs = parseDateOnly(point.date).getTime();
    const ratio = Math.min(1, Math.max(0, (dateMs - startMs) / (endMs - startMs)));
    const x = padding.left + ratio * plotWidth;
    let cumulative = 0;
    const layers = {};

    for (const bucket of buckets) {
      const bottom = cumulative;
      cumulative += point[bucket.key];
      layers[bucket.key] = {
        bottomY: padding.top + (1 - bottom / yMax) * plotHeight,
        topY: padding.top + (1 - cumulative / yMax) * plotHeight,
      };
    }

    return { ...point, total: cumulative, x, layers };
  });
  const baselineY = padding.top + plotHeight;
  const grid = yTicks.map((value) => {
    const y = padding.top + (1 - value / yMax) * plotHeight;
    return `
      <line class="chart-grid-line" x1="${padding.left}" y1="${round(y)}" x2="${width - padding.right}" y2="${round(y)}"></line>
      <text class="chart-axis-label" x="${padding.left - 12}" y="${round(y + 4)}" text-anchor="end">${formatNumber(value)}</text>
    `;
  }).join("");
  const monthTicks = buildMonthTicks(rangeStart, rangeEnd).map((tick) => {
    const ratio = Math.min(1, Math.max(0, (tick.getTime() - startMs) / (endMs - startMs)));
    const x = padding.left + ratio * plotWidth;
    return `<text class="chart-axis-label" x="${round(x)}" y="${height - 16}" text-anchor="middle">${formatMonth(tick)}</text>`;
  }).join("");
  const releaseOverlay = showReleaseOverlay
    ? renderReleaseOverlay(dashboard.releaseMarkers, {
      width,
      padding,
      plotWidth,
      baselineY,
      startMs,
      endMs,
    })
    : "";
  const areas = buckets.map((bucket) => {
    const upper = coordinates.map((point) => `${round(point.x)},${round(point.layers[bucket.key].topY)}`).join(" ");
    const lower = [...coordinates].reverse().map((point) => `${round(point.x)},${round(point.layers[bucket.key].bottomY)}`).join(" ");
    return `<polygon class="chart-priority-area chart-priority-area-${escapeHtml(bucket.className)}" points="${upper} ${lower}"></polygon>`;
  }).join("");
  const lines = buckets.map((bucket) => {
    const line = coordinates.map((point) => `${round(point.x)},${round(point.layers[bucket.key].topY)}`).join(" ");
    return `<polyline class="chart-priority-line chart-priority-line-${escapeHtml(bucket.className)}" points="${line}"></polyline>`;
  }).join("");
  const topBucket = buckets.at(-1).key;
  const hoverPoints = coordinates.map((point, index) => {
    const previousX = index === 0 ? padding.left : (coordinates[index - 1].x + point.x) / 2;
    const nextX = index === coordinates.length - 1 ? width - padding.right : (point.x + coordinates[index + 1].x) / 2;
    const hitX = Math.max(padding.left, previousX);
    const hitWidth = Math.max(10, Math.min(width - padding.right, nextX) - hitX);
    const tooltipWidth = 520;
    const tooltipHeight = 48;
    const tooltipX = Math.min(width - padding.right - tooltipWidth, Math.max(padding.left, point.x - tooltipWidth / 2));
    const tooltipY = Math.max(padding.top + 4, point.layers[topBucket].topY - tooltipHeight - 14);
    const bucketSummary = buckets.map((bucket) => `${bucket.label}: ${formatNumber(point[bucket.key])}`).join(" · ");

    return `
      <g class="chart-hover-point">
        <rect class="chart-hitbox" x="${round(hitX)}" y="${padding.top}" width="${round(hitWidth)}" height="${plotHeight}"></rect>
        <circle class="chart-marker chart-marker-${escapeHtml(buckets.at(-1).className)}" cx="${round(point.x)}" cy="${round(point.layers[topBucket].topY)}" r="5"></circle>
        <g class="chart-tooltip" transform="translate(${round(tooltipX)} ${round(tooltipY)})">
          <rect width="${tooltipWidth}" height="${tooltipHeight}" rx="8"></rect>
          <text class="chart-tooltip-date" x="12" y="17">${escapeHtml(formatTooltipDate(point.date))}</text>
          <text class="chart-tooltip-count" x="12" y="34">${escapeHtml(bucketSummary)}</text>
        </g>
      </g>
    `;
  }).join("");

  return `
    <svg class="line-chart resolution-outcome-breakdown-chart" viewBox="0 0 ${width} ${height}" role="img" aria-label="Resolution breakdown trend">
      ${grid}
      <line class="chart-axis" x1="${padding.left}" y1="${baselineY}" x2="${width - padding.right}" y2="${baselineY}"></line>
      ${areas}
      ${releaseOverlay}
      ${lines}
      ${monthTicks}
      ${hoverPoints}
    </svg>
  `;
}

function getResolutionOutcomeBuckets(dashboard = {}) {
  const buckets = Array.isArray(dashboard.resolutionOutcomeBuckets) && dashboard.resolutionOutcomeBuckets.length
    ? dashboard.resolutionOutcomeBuckets
    : [
      { key: "done", label: "Done", className: "p3" },
      { key: "wontFix", label: "Won't Fix", className: "p1" },
      { key: "byDesign", label: "By Design", className: "p2" },
      { key: "duplicate", label: "Duplicate", className: "p0" },
      { key: "other", label: "Other", className: "none" },
    ];
  const classNames = ["p3", "p2", "p1", "p0", "none"];

  return buckets.map((bucket, index) => ({
    ...bucket,
    label: bucket.label || bucket.key,
    className: bucket.className || classNames[index] || "none",
  }));
}

function getResolutionOutcomeTotal(point) {
  if (!point) {
    return null;
  }

  const total = Number(point.total);
  if (Number.isFinite(total)) {
    return total;
  }

  const bucketTotal = getResolutionOutcomeBuckets().reduce((sum, bucket) => (
    sum + (Number(point[bucket.key]) || 0)
  ), 0);
  return Number.isFinite(bucketTotal) ? bucketTotal : null;
}

function getResolutionOutcomeRatio(point) {
  const total = getResolutionOutcomeTotal(point);
  const done = Number(point?.done);
  if (!Number.isFinite(total) || total <= 0 || !Number.isFinite(done)) {
    return null;
  }

  return (done / total) * 100;
}

function renderResolutionSpeedPanel(dashboard, position) {
  if (position === "r1c2") {
    return renderCycleTimePriorityPanel(dashboard, position);
  }

  return renderOverallCycleTimePanel(dashboard, position);
}

function renderOverallCycleTimePanel(dashboard, position) {
  const latestPoint = dashboard.view === "snapshot"
    ? dashboard.cycleTimeSnapshot
    : dashboard.cycleTimeDataPoints?.at(-1);
  const value = Number(latestPoint?.overall);

  return `
    <article class="bug-chart-panel">
      <div class="bug-chart-header">
        <h2>${escapeHtml("Overall Cycle Time")}</h2>
        ${Number.isFinite(value) ? `<span class="chart-total-pill">${formatDays(value)} avg</span>` : ""}
      </div>
      ${dashboard.view === "snapshot" ? renderOverallCycleTimeSnapshot(dashboard) : renderCycleTimeLineChart(dashboard.cycleTimeDataPoints, dashboard)}
    </article>
  `;
}

function renderOverallCycleTimeSnapshot(dashboard) {
  const snapshot = dashboard.cycleTimeSnapshot || {};
  const value = Number(snapshot.overall);

  if (!snapshot.available || !Number.isFinite(value)) {
    return `
      <div class="snapshot-panel empty-snapshot">
        <strong>No snapshot available for this date</strong>
        <span>${escapeHtml(formatDateOnly(dashboard.snapshotDate))}</span>
      </div>
    `;
  }

  return `
    <div class="snapshot-panel">
      <span class="snapshot-label">Snapshot for ${escapeHtml(formatDateOnly(dashboard.snapshotDate))}</span>
      <strong>${formatDays(value)}</strong>
      <span class="snapshot-caption">Average Cycle Time</span>
    </div>
  `;
}

function renderCycleTimePriorityPanel(dashboard, position) {
  const buckets = getCyclePriorityBuckets(dashboard);
  const usesReaderCycleTime = String(dashboard.source || "").includes("Project Reader");
  const latestPoint = dashboard.view === "snapshot"
    ? dashboard.cycleTimeSnapshot
    : dashboard.cycleTimePriorityDataPoints?.at(-1);
  const values = buckets
    .map((bucket) => Number(latestPoint?.[bucket.key]))
    .filter(Number.isFinite);
  const priorityAverage = values.length
    ? values.reduce((sum, value) => sum + value, 0) / values.length
    : null;
  // Reader supplies the factual aggregate as `overall`; use it instead of an
  // unweighted average of priority groups. Reader mode intentionally fails
  // closed when that factual aggregate is unavailable: it must never borrow
  // a legacy-style display calculation.
  const overall = Number(latestPoint?.overall);
  const average = usesReaderCycleTime
    ? (Number.isFinite(overall) ? overall : null)
    : (Number.isFinite(overall) ? overall : priorityAverage);

  return `
    <article class="bug-chart-panel">
      <div class="bug-chart-header">
        <h2>${escapeHtml("Cycle Time by Priority")}</h2>
        <div class="chart-header-actions">
          ${buckets.map((bucket) => renderChartLegendPill(bucket.className, bucket.label)).join("")}
          ${Number.isFinite(average) ? `<span class="chart-total-pill">${formatDays(average)} avg</span>` : ""}
        </div>
      </div>
      ${dashboard.view === "snapshot" ? renderCycleTimePrioritySnapshot(dashboard) : renderCycleTimePriorityChart(dashboard.cycleTimePriorityDataPoints, dashboard)}
    </article>
  `;
}

function renderCycleTimePrioritySnapshot(dashboard) {
  const snapshot = dashboard.cycleTimeSnapshot || {};
  const buckets = getCyclePriorityBuckets(dashboard);
  const hasAnyValue = buckets.some((bucket) => Number.isFinite(Number(snapshot[bucket.key])));

  if (!snapshot.available || !hasAnyValue) {
    return `
      <div class="snapshot-panel empty-snapshot">
        <strong>No snapshot available for this date</strong>
        <span>${escapeHtml(formatDateOnly(dashboard.snapshotDate))}</span>
      </div>
    `;
  }

  const maxValue = Math.max(...buckets.map((bucket) => Number(snapshot[bucket.key]) || 0), 1);

  return `
    <div class="bucket-bar-chart cycle-time-bar-chart" style="--bucket-count: ${buckets.length}" role="img" aria-label="Cycle time by priority snapshot">
      ${buckets.map((bucket) => {
        const value = Number(snapshot[bucket.key]);
        const hasValue = Number.isFinite(value);
        const height = hasValue ? Math.max(8, (value / maxValue) * 220) : 2;

        return `
          <div class="bucket-bar-column">
            <strong>${hasValue ? formatDays(value) : "No data"}</strong>
            <span class="bucket-bar bucket-bar-${escapeHtml(bucket.className)}" style="height: ${round(height)}px"></span>
            <small>${escapeHtml(bucket.label)}</small>
          </div>
        `;
      }).join("")}
    </div>
  `;
}

function renderAgeDistributionPanel(dashboard, position) {
  const latestPoint = dashboard.view === "snapshot"
    ? dashboard.ageDistributionSnapshot
    : dashboard.ageDistributionDataPoints?.at(-1);
  const total = getBucketTotal(latestPoint, ageBuckets);
  const title = dashboard.kpiId === "critical_aging"
    ? "Critical Bugs by Age Distribution"
    : "Bugs by Age Distribution";

  return `
    <article class="bug-chart-panel">
      <div class="bug-chart-header">
        <h2>${escapeHtml(title)}</h2>
        <div class="chart-header-actions">
          ${ageBuckets.map((bucket) => renderChartLegendPill(bucket.className, bucket.label)).join("")}
          ${Number.isFinite(total) ? `<span class="chart-total-pill">${formatNumber(total)} bugs</span>` : ""}
        </div>
      </div>
      ${dashboard.view === "snapshot" ? renderAgeDistributionSnapshot(dashboard) : renderAgeDistributionChart(dashboard.ageDistributionDataPoints, dashboard)}
    </article>
  `;
}

function renderAgeDistributionSnapshot(dashboard) {
  const snapshot = dashboard.ageDistributionSnapshot || {};

  if (!snapshot.available) {
    return `
      <div class="snapshot-panel empty-snapshot">
        <strong>No snapshot available for this date</strong>
        <span>${escapeHtml(formatDateOnly(dashboard.snapshotDate))}</span>
      </div>
    `;
  }

  return renderBucketBarChart(snapshot, ageBuckets, "age");
}

function renderPriorityAgePanel(dashboard, position) {
  const latestPoint = dashboard.view === "snapshot"
    ? dashboard.priorityAgeSnapshot
    : dashboard.priorityAgeDataPoints?.at(-1);
  const priorities = getPriorityAgePriorities(dashboard);
  const total = dashboard.view === "snapshot"
    ? getPriorityAgeSnapshotTotal(latestPoint, priorities)
    : getPriorityAgeTrendTotal(latestPoint, priorities);
  const title = dashboard.kpiId === "critical_aging"
    ? "Critical Open Bugs by Priority and Age"
    : "Open Bugs by Priority and Age";

  return `
    <article class="bug-chart-panel">
      <div class="bug-chart-header priority-age-header">
        <div>
          <h2>${escapeHtml(title)}</h2>
        </div>
        <div class="chart-header-actions">
          ${(dashboard.view === "snapshot" ? priorityAgeBuckets : priorities)
            .map((item) => renderChartLegendPill(item.className, item.shortLabel || item.label))
            .join("")}
          ${Number.isFinite(total) ? `<span class="chart-total-pill">${formatNumber(total)} bugs</span>` : ""}
        </div>
      </div>
      ${dashboard.view === "snapshot" ? renderPriorityAgeSnapshot(dashboard) : renderPriorityAgeTrendChart(dashboard.priorityAgeDataPoints, dashboard)}
    </article>
  `;
}

function renderPriorityAgeSnapshot(dashboard) {
  const snapshot = dashboard.priorityAgeSnapshot || {};
  const priorities = getPriorityAgePriorities(dashboard);

  if (!snapshot.available) {
    return `
      <div class="snapshot-panel empty-snapshot">
        <strong>No snapshot available for this date</strong>
        <span>${escapeHtml(formatDateOnly(dashboard.snapshotDate))}</span>
      </div>
    `;
  }

  const totals = priorities.map((priority) => getPriorityAgePriorityTotal(snapshot, priority.key));
  const maxTotal = Math.max(...totals, 1);

  return `
    <div class="priority-age-chart" role="img" aria-label="Open bugs by priority and age">
      ${priorities.map((priority, index) => {
        const priorityData = snapshot[priority.key] || {};
        const total = totals[index];

        return `
          <div class="priority-age-row">
            <span class="priority-age-label">${escapeHtml(priority.label)}</span>
            <div class="priority-age-track">
              <div class="priority-age-bar" style="width: ${round((total / maxTotal) * 100)}%">
                ${priorityAgeBuckets.map((bucket) => {
                  const value = Number(priorityData[bucket.key]) || 0;
                  const width = total ? (value / total) * 100 : 0;
                  const percent = total ? (value / total) * 100 : 0;
                  const tooltip = `${priority.label} | ${bucket.label} | ${formatNumber(value)} bugs | ${round(percent)}%`;

                  return `
                    <span
                      class="priority-age-segment priority-age-segment-${escapeHtml(bucket.className)}"
                      style="width: ${round(width)}%"
                      title="${escapeHtml(tooltip)}"
                      aria-label="${escapeHtml(tooltip)}"
                    ></span>
                  `;
                }).join("")}
              </div>
            </div>
            <strong>${formatNumber(total)}</strong>
          </div>
        `;
      }).join("")}
    </div>
  `;
}

function getPriorityAgeSnapshotTotal(point, priorities = priorityAgePriorities) {
  if (!point) {
    return null;
  }

  return priorities
    .map((priority) => getPriorityAgePriorityTotal(point, priority.key))
    .reduce((sum, value) => sum + value, 0);
}

function getPriorityAgeTrendTotal(point, priorities = priorityAgePriorities) {
  if (!point) {
    return null;
  }

  const values = priorities.map((priority) => Number(point[priority.key]));
  return values.every(Number.isFinite)
    ? values.reduce((sum, value) => sum + value, 0)
    : null;
}

function getPriorityAgePriorityTotal(point, priorityKey) {
  const priority = point?.[priorityKey] || {};
  return priorityAgeBuckets
    .map((bucket) => Number(priority[bucket.key]) || 0)
    .reduce((sum, value) => sum + value, 0);
}

function renderLivePriorityPanel(dashboard, position) {
  const buckets = getDashboardPriorityBuckets(dashboard);
  const latestPoint = dashboard.view === "snapshot"
    ? dashboard.prioritySnapshot
    : dashboard.priorityDataPoints?.at(-1);
  const total = getPriorityTotal(latestPoint, buckets);

  return `
    <article class="bug-chart-panel">
      <div class="bug-chart-header">
        <h2>${escapeHtml("Bugs by Priority")}</h2>
        <div class="chart-header-actions">
          ${buckets.map((bucket) => renderChartLegendPill(bucket.className, bucket.label)).join("")}
          ${Number.isFinite(total) ? `<span class="chart-total-pill">${formatNumber(total)} bugs</span>` : ""}
        </div>
      </div>
      ${dashboard.view === "snapshot" ? renderLivePrioritySnapshot(dashboard) : renderLivePriorityChart(dashboard.priorityDataPoints, dashboard)}
    </article>
  `;
}

function getPriorityTotal(point, buckets = priorityBuckets) {
  return getBucketTotal(point, buckets);
}

function getBucketTotal(point, buckets) {
  if (!point) {
    return null;
  }

  const values = buckets.map((bucket) => Number(point[bucket.key]));
  return values.every(Number.isFinite)
    ? values.reduce((sum, value) => sum + value, 0)
    : null;
}

function renderLivePrioritySnapshot(dashboard) {
  const snapshot = dashboard.prioritySnapshot || {};

  if (!snapshot.available) {
    return `
      <div class="snapshot-panel empty-snapshot">
        <strong>No snapshot available for this date</strong>
        <span>${escapeHtml(formatDateOnly(dashboard.snapshotDate))}</span>
      </div>
    `;
  }

  return renderBucketBarChart(snapshot, getDashboardPriorityBuckets(dashboard), "priority");
}

function renderBugRiskPanel(dashboard, position) {
  if (position === "r1c2") {
    return renderHighPriorityBugRatePanel(dashboard, position);
  }

  if (position === "r2c1") {
    return renderBugRiskPriorityPanel(dashboard, position);
  }

  return renderCriticalVsNonCriticalPanel(dashboard, position);
}

function renderCriticalVsNonCriticalPanel(dashboard, position) {
  const groups = getBugRiskGroupBuckets(dashboard);
  const latestPoint = dashboard.view === "snapshot"
    ? dashboard.prioritySnapshot
    : dashboard.priorityDataPoints?.at(-1);
  const groupedPoint = getBugRiskGroupedPoint(latestPoint, dashboard);
  const total = getBucketTotal(groupedPoint, groups);

  return `
    <article class="bug-chart-panel">
      <div class="bug-chart-header">
        <h2>${escapeHtml("Critical vs Non-Critical")}</h2>
        <div class="chart-header-actions">
          ${groups.map((bucket) => renderChartLegendPill(bucket.className, bucket.label)).join("")}
          ${Number.isFinite(total) ? `<span class="chart-total-pill">${formatNumber(total)} bugs</span>` : ""}
        </div>
      </div>
      ${dashboard.view === "snapshot" ? renderCriticalVsNonCriticalSnapshot(dashboard) : renderBugRiskSeriesChart(
        getBugRiskGroupedTrendPoints(dashboard.priorityDataPoints, dashboard),
        dashboard,
        groups,
        "Critical vs non-critical bugs trend",
      )}
    </article>
  `;
}

function renderCriticalVsNonCriticalSnapshot(dashboard) {
  const snapshot = dashboard.prioritySnapshot || {};

  if (!snapshot.available) {
    return `
      <div class="snapshot-panel empty-snapshot">
        <strong>No snapshot available for this date</strong>
        <span>${escapeHtml(formatDateOnly(dashboard.snapshotDate))}</span>
      </div>
    `;
  }

  return renderBucketBarChart(getBugRiskGroupedPoint(snapshot, dashboard), getBugRiskGroupBuckets(dashboard), "priority");
}

function renderHighPriorityBugRatePanel(dashboard, position) {
  const latestPoint = dashboard.view === "snapshot"
    ? dashboard.prioritySnapshot
    : dashboard.priorityDataPoints?.at(-1);
  const rate = getHighPriorityBugRate(latestPoint, dashboard);
  const highPriorityLabel = dashboard.bugRiskGroups?.criticalLabel || "P0 + P1";

  return `
    <article class="bug-chart-panel">
      <div class="bug-chart-header">
        <h2>${escapeHtml("High-Priority Bug Rate")}</h2>
        <div class="chart-header-actions">
          ${renderChartLegendPill("p1", `${highPriorityLabel} rate`)}
          ${Number.isFinite(rate) ? `<span class="chart-total-pill">${formatPercent(rate)}</span>` : ""}
        </div>
      </div>
      ${dashboard.view === "snapshot" ? renderHighPriorityBugRateSnapshot(dashboard) : renderBugRiskSeriesChart(
        getHighPriorityBugRateTrendPoints(dashboard.priorityDataPoints, dashboard),
        dashboard,
        [{ key: "rate", label: "High-Priority Bug Rate", className: "p1" }],
        "High-priority bug rate trend",
        { valueFormatter: formatPercent, axisFormatter: formatPercentAxis },
      )}
    </article>
  `;
}

function renderHighPriorityBugRateSnapshot(dashboard) {
  const snapshot = dashboard.prioritySnapshot || {};
  const rate = getHighPriorityBugRate(snapshot, dashboard);

  if (!snapshot.available || !Number.isFinite(rate)) {
    return `
      <div class="snapshot-panel empty-snapshot">
        <strong>No snapshot available for this date</strong>
        <span>${escapeHtml(formatDateOnly(dashboard.snapshotDate))}</span>
      </div>
    `;
  }

  return `
    <div class="snapshot-panel">
      <span class="snapshot-label">Snapshot for ${escapeHtml(formatDateOnly(dashboard.snapshotDate))}</span>
      <strong>${formatPercent(rate)}</strong>
      <span class="snapshot-caption">${escapeHtml(dashboard.bugRiskGroups?.criticalLabel || "P0 + P1")} of open LIVE bugs</span>
    </div>
  `;
}

function renderBugRiskPriorityPanel(dashboard, position) {
  const buckets = getDashboardPriorityBuckets(dashboard);
  const latestPoint = dashboard.view === "snapshot"
    ? dashboard.prioritySnapshot
    : dashboard.priorityDataPoints?.at(-1);
  const total = getPriorityTotal(latestPoint, buckets);

  return `
    <article class="bug-chart-panel">
      <div class="bug-chart-header">
        <h2>${escapeHtml("Open Bugs by Priority")}</h2>
        <div class="chart-header-actions">
          ${buckets.map((bucket) => renderChartLegendPill(bucket.className, bucket.label)).join("")}
          ${Number.isFinite(total) ? `<span class="chart-total-pill">${formatNumber(total)} bugs</span>` : ""}
        </div>
      </div>
      ${dashboard.view === "snapshot" ? renderBugRiskPrioritySnapshot(dashboard) : renderBugRiskSeriesChart(
        dashboard.priorityDataPoints,
        dashboard,
        buckets.filter((bucket) => bucket.key !== "none"),
        "Open bugs by priority trend",
      )}
    </article>
  `;
}

function renderBugRiskPrioritySnapshot(dashboard) {
  const snapshot = dashboard.prioritySnapshot || {};

  if (!snapshot.available) {
    return `
      <div class="snapshot-panel empty-snapshot">
        <strong>No snapshot available for this date</strong>
        <span>${escapeHtml(formatDateOnly(dashboard.snapshotDate))}</span>
      </div>
    `;
  }

  return renderBucketBarChart(snapshot, getDashboardPriorityBuckets(dashboard), "priority");
}

function getBugRiskGroupedTrendPoints(points, dashboard = {}) {
  return (points || []).map((point) => getBugRiskGroupedPoint(point, dashboard));
}

function getBugRiskGroupedPoint(point = {}, dashboard = {}) {
  if (dashboard.usesReaderCriticality) {
    return {
      date: point.date,
      critical: Number(point.critical) || 0,
      nonCritical: Number(point.nonCritical) || 0,
    };
  }
  return {
    date: point.date,
    critical: getPriorityCriticalCount(point),
    nonCritical: getPriorityNonCriticalCount(point),
  };
}

function getHighPriorityBugRateTrendPoints(points, dashboard = {}) {
  return (points || []).map((point) => ({
    date: point.date,
    rate: getHighPriorityBugRate(point, dashboard),
  }));
}

function getHighPriorityBugRate(point, dashboard = {}) {
  const total = getPriorityTotal(point, getDashboardPriorityBuckets(dashboard));
  if (!Number.isFinite(total) || total <= 0) {
    return null;
  }

  const critical = dashboard.usesReaderCriticality
    ? Number(point?.critical) || 0
    : getPriorityCriticalCount(point);
  return (critical / total) * 100;
}

function getPriorityCriticalCount(point) {
  return ["p0", "blocker", "p1"]
    .map((key) => Number(point?.[key]) || 0)
    .reduce((sum, value) => sum + value, 0);
}

function getPriorityNonCriticalCount(point) {
  return ["p2", "p3", "trivial"]
    .map((key) => Number(point?.[key]) || 0)
    .reduce((sum, value) => sum + value, 0);
}

function renderHotspotPanel(dashboard, position) {
  if (position === "r1c2") {
    return renderComponentRiskHotspotsPanel(dashboard, position);
  }

  if (position === "r2c1") {
    return renderHotspotPriorityMixPanel(dashboard, position);
  }

  return renderDefectConcentrationPanel(dashboard, position);
}

function renderDefectConcentrationPanel(dashboard, position) {
  const dimension = getHotspotDimensionLabel(dashboard);
  const showLegend = state.dashboardOptions.hotspotConcentrationLegend !== "hide";
  const legendToggleLabel = showLegend ? "Hide legend ▲" : "Show legend ▼";
  const legendToggleValue = showLegend ? "hide" : "show";

  return `
    <article class="bug-chart-panel">
      <div class="bug-chart-header">
        <h2>${escapeHtml(`Defect Concentration by ${dimension}`)}</h2>
        ${dashboard.view === "trend" ? `
          <div class="chart-header-actions">
            <button
              class="chart-legend-pill hotspot-legend-toggle"
              data-action="set-dashboard-option"
              data-option="hotspotConcentrationLegend"
              data-value="${legendToggleValue}"
            >${legendToggleLabel}</button>
          </div>
        ` : ""}
      </div>
      ${dashboard.view === "snapshot" ? renderDefectConcentrationSnapshot(dashboard) : renderDefectConcentrationTrend(dashboard)}
    </article>
  `;
}

function renderDefectConcentrationSnapshot(dashboard) {
  const snapshot = dashboard.componentSnapshot || {};

  if (!snapshot.available) {
    return renderNoSnapshotMessage(dashboard);
  }

  const components = getTreemapComponents(snapshot);
  return `
    <div class="hotspot-treemap">
      ${components.map((component) => {
        const percent = snapshot.total ? (component.total / snapshot.total) * 100 : 0;
        const tooltip = getComponentTooltip(component, snapshot, dashboard);
        return `
          <div
            class="hotspot-tile hotspot-tile-${escapeHtml(getComponentPriorityClass(component))}"
            style="flex-basis: ${round(Math.max(8, percent))}%"
            title="${escapeHtml(tooltip)}"
          >
            <strong>${escapeHtml(component.name)}</strong>
            <span>${formatNumber(component.total)}</span>
          </div>
        `;
      }).join("")}
    </div>
  `;
}

function renderDefectConcentrationTrend(dashboard) {
  const dimension = getHotspotDimensionLabel(dashboard);
  const points = (dashboard.componentDataPoints || []).map((point) => ({
    date: point.date,
    top3: getTopComponentConcentration(point, 3),
    top5: getTopComponentConcentration(point, 5),
  }));
  const latest = getLatestHotspotSnapshot(dashboard);
  const showLegend = state.dashboardOptions.hotspotConcentrationLegend !== "hide";
  const top3Components = getTopComponentNames(latest, 3);
  const top5Components = getTopComponentNames(latest, 5);
  return `
    ${renderBugRiskSeriesChart(points, dashboard, [
      { key: "top3", label: "Top 3 concentration", className: "p1" },
      { key: "top5", label: "Top 5 concentration", className: "p2" },
    ], `Defect concentration by ${dimension.toLowerCase()} trend`, { valueFormatter: formatPercent, axisFormatter: formatPercentAxis })}
    ${showLegend ? `
      <div class="hotspot-bottom-legend">
        <div class="hotspot-bottom-legend-row">
          ${top3Components.map((name) => renderChartLegendPill("p1", name)).join("")}
        </div>
        <div class="hotspot-bottom-legend-row">
          ${top5Components.map((name) => renderChartLegendPill("p2", name)).join("")}
        </div>
      </div>
    ` : ""}
  `;
}

function renderComponentRiskHotspotsPanel(dashboard, position) {
  const buckets = getHotspotPriorityBuckets(dashboard);
  const dimension = getHotspotDimensionLabel(dashboard);
  const showLegend = state.dashboardOptions.hotspotRiskLegend !== "hide";
  const legendToggleLabel = showLegend ? "Hide legend ▲" : "Show legend ▼";
  const legendToggleValue = showLegend ? "hide" : "show";

  return `
    <article class="bug-chart-panel">
      <div class="bug-chart-header">
        <h2>${escapeHtml(`Risk Score by ${dimension}`)}</h2>
        ${dashboard.view === "snapshot" ? `<div class="chart-header-actions">${buckets.map((bucket) => renderChartLegendPill(bucket.className, bucket.label)).join("")}</div>` : `
          <div class="chart-header-actions">
            <button
              class="chart-legend-pill hotspot-legend-toggle"
              data-action="set-dashboard-option"
              data-option="hotspotRiskLegend"
              data-value="${legendToggleValue}"
            >${legendToggleLabel}</button>
          </div>
        `}
      </div>
      ${dashboard.view === "snapshot" ? renderComponentRiskHotspotsSnapshot(dashboard) : renderComponentRiskTrend(dashboard)}
    </article>
  `;
}

function renderComponentRiskHotspotsSnapshot(dashboard) {
  const snapshot = dashboard.componentSnapshot || {};

  if (!snapshot.available) {
    return renderNoSnapshotMessage(dashboard);
  }

  const components = [...(snapshot.components || [])]
    .sort((left, right) => right.riskScore - left.riskScore || right.total - left.total)
    .slice(0, 10);
  const maxRisk = Math.max(...components.map((component) => Number(component.riskScore) || 0), 1);

  return `
    <div class="hotspot-risk-bars">
      ${components.map((component) => {
        const tooltip = getComponentTooltip(component, snapshot, dashboard, true);
        return `
          <div class="hotspot-risk-row" title="${escapeHtml(tooltip)}">
            <span>${escapeHtml(component.name)}</span>
            <div class="hotspot-risk-track">
              <div class="hotspot-risk-bar" style="width: ${round((component.riskScore / maxRisk) * 100)}%">
                ${getHotspotPriorityBuckets(dashboard).map((bucket) => {
                  const weighted = getHotspotWeightedPriority(component, bucket.key);
                  const width = component.riskScore ? (weighted / component.riskScore) * 100 : 0;
                  return `<span class="hotspot-segment hotspot-segment-${escapeHtml(bucket.className)}" style="width: ${round(width)}%"></span>`;
                }).join("")}
              </div>
            </div>
            <strong>${formatNumber(component.riskScore)}</strong>
          </div>
        `;
      }).join("")}
    </div>
  `;
}

function renderComponentRiskTrend(dashboard) {
  const dimension = getHotspotDimensionLabel(dashboard);
  const selected = getHotspotSelectedComponents(dashboard);
  const points = getHotspotComponentSeriesPoints(dashboard, selected, "riskScore");
  const showLegend = state.dashboardOptions.hotspotRiskLegend !== "hide";

  return `
    ${renderBugRiskSeriesChart(points, dashboard, selected.map((name, index) => ({
      key: getHotspotSeriesKey(index),
      label: name,
      className: `series-${index + 1}`,
    })), `Risk Score by ${dimension.toLowerCase()} trend`)}
    ${showLegend ? `
      <div class="hotspot-bottom-legend">
        ${selected.map((name, index) => renderChartLegendPill(`series-${index + 1}`, name)).join("")}
      </div>
    ` : ""}
  `;
}

function renderHotspotPriorityMixPanel(dashboard, position) {
  const buckets = getHotspotPriorityBuckets(dashboard);
  const dimension = getHotspotDimensionLabel(dashboard);
  return `
    <article class="bug-chart-panel">
      <div class="bug-chart-header">
        <h2>${escapeHtml(`Bug Count by ${dimension}`)}</h2>
        <div class="chart-header-actions">
          ${buckets.map((bucket) => renderChartLegendPill(bucket.className, bucket.label)).join("")}
        </div>
      </div>
      ${dashboard.view === "snapshot" ? renderHotspotPriorityMixSnapshot(dashboard) : renderHotspotPriorityMixTrend(dashboard)}
    </article>
  `;
}

function renderHotspotPriorityMixSnapshot(dashboard) {
  const snapshot = dashboard.componentSnapshot || {};

  if (!snapshot.available) {
    return renderNoSnapshotMessage(dashboard);
  }

  const components = [...(snapshot.components || [])]
    .sort((left, right) => right.riskScore - left.riskScore || right.total - left.total)
    .slice(0, 5);
  const maxTotal = Math.max(...components.map((component) => Number(component.total) || 0), 1);

  return `
    <div class="hotspot-risk-bars">
      ${components.map((component) => {
        const tooltip = getComponentTooltip(component, snapshot, dashboard);
        return `
          <div class="hotspot-risk-row" title="${escapeHtml(tooltip)}">
            <span>${escapeHtml(component.name)}</span>
            <div class="hotspot-risk-track">
              <div class="hotspot-risk-bar" style="width: ${round((component.total / maxTotal) * 100)}%">
                ${getHotspotPriorityBuckets(dashboard).map((bucket) => {
                  const value = Number(component[bucket.key]) || 0;
                  const width = component.total ? (value / component.total) * 100 : 0;
                  return `<span class="hotspot-segment hotspot-segment-${escapeHtml(bucket.className)}" style="width: ${round(width)}%"></span>`;
                }).join("")}
              </div>
            </div>
            <strong>${formatNumber(component.total)}</strong>
          </div>
        `;
      }).join("")}
    </div>
  `;
}

function renderHotspotPriorityMixTrend(dashboard) {
  const dimension = getHotspotDimensionLabel(dashboard);
  const componentNames = getHotspotComponentNames(dashboard);
  const defaultComponent = getHotspotSelectedComponents(dashboard)[0] || componentNames[0] || "";
  const savedComponent = state.dashboardOptions.hotspotPriorityMixComponent;
  const selectedComponent = componentNames.includes(savedComponent) ? savedComponent : defaultComponent;
  const points = (dashboard.componentDataPoints || []).map((point) => {
    const component = getComponentByName(point, selectedComponent);
    return {
      date: point.date,
      none: 0,
      ...(Object.hasOwn(component || {}, "trivial") ? { trivial: Number(component?.trivial) || 0 } : {}),
      p3: Number(component?.p3) || 0,
      p2: Number(component?.p2) || 0,
      p1: Number(component?.p1) || 0,
      p0: Number(component?.p0) || 0,
    };
  });

  return `
    <label class="hotspot-component-select">
      <span>Selected ${escapeHtml(dimension.toLowerCase())}</span>
      <select data-action="set-hotspot-priority-mix-component">
        ${componentNames.map((name) => `
          <option value="${escapeHtml(name)}" ${name === selectedComponent ? "selected" : ""}>${escapeHtml(name)}</option>
        `).join("")}
      </select>
    </label>
    ${renderLivePriorityChart(points, dashboard)}
  `;
}

function renderNoSnapshotMessage(dashboard) {
  return `
    <div class="snapshot-panel empty-snapshot">
      <strong>No snapshot available for this date</strong>
      <span>${escapeHtml(formatDateOnly(dashboard.snapshotDate))}</span>
    </div>
  `;
}

function renderEmptyChartMessage(message) {
  return `
    <div class="snapshot-panel empty-snapshot">
      <strong>${escapeHtml(message)}</strong>
    </div>
  `;
}

function getHotspotSelectedComponents(dashboard) {
  const latest = getLatestHotspotSnapshot(dashboard);
  return [...(latest?.components || [])]
    .sort((left, right) => right.riskScore - left.riskScore || right.total - left.total)
    .slice(0, 3)
    .map((component) => component.name);
}

function getHotspotComponentNames(dashboard) {
  return [...new Set((dashboard.componentDataPoints || []).flatMap((snapshot) => (
    (snapshot.components || []).map((component) => component.name)
  )))]
    .sort((left, right) => left.localeCompare(right));
}

function getLatestHotspotSnapshot(dashboard) {
  return dashboard.view === "snapshot"
    ? dashboard.componentSnapshot
    : dashboard.componentDataPoints?.at(-1);
}

function getTreemapComponents(snapshot) {
  const sorted = [...(snapshot.components || [])]
    .sort((left, right) => right.total - left.total || right.riskScore - left.riskScore);
  const visible = sorted.slice(0, 15);
  const remaining = sorted.slice(15);

  if (!remaining.length) {
    return visible;
  }

  const other = remaining.reduce((summary, component) => {
    summary.total += Number(component.total) || 0;
    summary.none += Number(component.none) || 0;
    summary.p0 += Number(component.p0) || 0;
    summary.p1 += Number(component.p1) || 0;
    summary.p2 += Number(component.p2) || 0;
    summary.p3 += Number(component.p3) || 0;
    summary.trivial += Number(component.trivial) || 0;
    summary.oldestAgeDays = Math.max(summary.oldestAgeDays, Number(component.oldestAgeDays) || 0);
    return summary;
  }, { name: "Other", total: 0, none: 0, p0: 0, p1: 0, p2: 0, p3: 0, trivial: 0, oldestAgeDays: 0 });
  other.riskScore = getHotspotRiskScore(other);
  return [...visible, other];
}

function getTopComponentConcentration(snapshot, count) {
  const total = Number(snapshot?.total) || 0;
  if (!total) {
    return 0;
  }

  const topTotal = [...(snapshot.components || [])]
    .sort((left, right) => right.total - left.total)
    .slice(0, count)
    .map((component) => Number(component.total) || 0)
    .reduce((sum, value) => sum + value, 0);
  return (topTotal / total) * 100;
}

function getTopComponentNames(snapshot, count) {
  return [...(snapshot?.components || [])]
    .sort((left, right) => right.total - left.total || right.riskScore - left.riskScore || left.name.localeCompare(right.name))
    .slice(0, count)
    .map((component) => component.name);
}

function getComponentPriorityClass(component) {
  if (Number(component?.p0) > 0) return "p0";
  if (Number(component?.p1) > 0) return "p1";
  if (Number(component?.p2) > 0) return "p2";
  if (Number(component?.p3) > 0) return "p3";
  return Number(component?.trivial) > 0 ? "trivial" : "none";
}

function getComponentTooltip(component, snapshot, dashboard = {}, includeRiskPercent = false) {
  const total = Number(snapshot?.total) || 0;
  const riskTotal = Number(snapshot?.totalRiskScore) || 0;
  const bugPercent = total ? (Number(component.total) / total) * 100 : 0;
  const riskPercent = riskTotal ? (Number(component.riskScore) / riskTotal) * 100 : 0;
  const parts = [
    component.name,
    `Total open LIVE bugs: ${formatNumber(component.total)}`,
    getHotspotPriorityBuckets(dashboard)
      .map((bucket) => `${bucket.label}: ${formatNumber(component[bucket.key])}`)
      .join(" | "),
    `${formatPercent(bugPercent)} of all open LIVE bugs`,
    `Oldest open bug age: ${formatNumber(component.oldestAgeDays)} days`,
  ];

  if (includeRiskPercent) {
    parts.splice(2, 0, `Risk Score: ${formatNumber(component.riskScore)}`);
    parts.push(`${formatPercent(riskPercent)} of total risk score`);
  }

  return parts.join("\n");
}

function getHotspotWeightedPriority(component, priorityKey) {
  const weights = { p0: 16, p1: 8, p2: 3, p3: 1, trivial: 0.5 };
  return (Number(component?.[priorityKey]) || 0) * (weights[priorityKey] || 0);
}

function getHotspotRiskScore(component) {
  return ["p0", "p1", "p2", "p3", "trivial"]
    .map((key) => getHotspotWeightedPriority(component, key))
    .reduce((sum, value) => sum + value, 0);
}

function getHotspotComponentSeriesPoints(dashboard, selected, metric) {
  return (dashboard.componentDataPoints || []).map((snapshot) => {
    const point = { date: snapshot.date };
    selected.forEach((name, index) => {
      const component = getComponentByName(snapshot, name);
      point[getHotspotSeriesKey(index)] = getHotspotMetricValue(component, metric);
    });
    return point;
  });
}

function getHotspotMetricValue(component, metric) {
  if (!component) {
    return 0;
  }

  if (metric === "total") {
    return Number(component.total) || 0;
  }

  if (metric === "critical") {
    return (Number(component.p0) || 0) + (Number(component.p1) || 0);
  }

  return Number(component.riskScore) || 0;
}

function getComponentByName(snapshot, name) {
  return (snapshot?.components || []).find((component) => component.name === name) || null;
}

function getHotspotSeriesKey(index) {
  return `component${index + 1}`;
}

function getHotspotDimensionLabel(dashboard = {}) {
  return dashboard.hotspotDimensionLabel === "Feature" ? "Feature" : "Component";
}

function renderBucketBarChart(snapshot, buckets, classPrefix) {
  const maxValue = Math.max(...buckets.map((bucket) => Number(snapshot[bucket.key]) || 0), 1);

  return `
    <div class="bucket-bar-chart ${escapeHtml(classPrefix)}-bar-chart" style="--bucket-count: ${buckets.length}" role="img" aria-label="Bugs by bucket snapshot">
      ${buckets.map((bucket) => {
        const value = Number(snapshot[bucket.key]) || 0;
        const height = Math.max(value > 0 ? 8 : 2, (value / maxValue) * 220);

        return `
          <div class="bucket-bar-column">
            <strong>${formatNumber(value)}</strong>
            <span class="bucket-bar bucket-bar-${escapeHtml(bucket.className)}" style="height: ${round(height)}px"></span>
            <small>${escapeHtml(bucket.label)}</small>
          </div>
        `;
      }).join("")}
    </div>
  `;
}

function renderCreatedResolvedPanel(dashboard, position) {
  return `
    <article class="bug-chart-panel">
      <div class="bug-chart-header">
        <h2>${escapeHtml("Created vs Resolved")}</h2>
        <div class="chart-header-actions">
          ${renderChartLegendPill("created", "Created")}
          ${renderChartLegendPill("resolved", "Resolved")}
        </div>
      </div>
      ${dashboard.view === "snapshot" ? renderCreatedResolvedSnapshot(dashboard) : renderCreatedResolvedChart(dashboard.createdResolvedDataPoints, dashboard)}
    </article>
  `;
}

function renderCreatedResolvedSnapshot(dashboard) {
  const snapshot = dashboard.createdResolvedSnapshot || {};

  if (!snapshot.available) {
    return `
      <div class="snapshot-panel empty-snapshot">
        <strong>No snapshot available for this date</strong>
        <span>${escapeHtml(formatDateOnly(dashboard.snapshotDate))}</span>
      </div>
    `;
  }

  return `
    <div class="created-resolved-snapshot">
      <article>
        <span>Created</span>
        <strong>${formatNumber(snapshot.created)}</strong>
      </article>
      <article>
        <span>Resolved</span>
        <strong>${formatNumber(snapshot.resolved)}</strong>
      </article>
    </div>
  `;
}

function renderLiveDevOpenBugsSnapshotPanel(dashboard, position) {
  return `
    <article class="bug-chart-panel">
      <div class="bug-chart-header">
        <h2>${escapeHtml("LIVE vs DEV Open Bugs")}</h2>
        <div class="chart-header-actions">
          ${renderChartLegendPill("live", "Live")}
          ${renderChartLegendPill("dev", "Development")}
        </div>
      </div>
      ${renderLiveDevSnapshotChart(dashboard)}
    </article>
  `;
}

function renderLiveDevOpenBugsPanel(dashboard, position) {
  const totalBugCount = dashboard.totalBugCount;
  const badge = renderBugCountBadge(totalBugCount, dashboard.jiraIssueSearchUrl, "bugs");

  return `
    <article class="bug-chart-panel">
      <div class="bug-chart-header">
        <h2>${escapeHtml("LIVE vs DEV Open Bugs")}</h2>
        <div class="chart-header-actions">
          ${renderChartLegendPill("live", "Live")}
          ${renderChartLegendPill("dev", "Development")}
          ${badge}
        </div>
      </div>
      ${renderLiveDevOpenBugsChart(dashboard.liveDevDataPoints, dashboard)}
    </article>
  `;
}

function renderLiveDevSnapshotChart(dashboard) {
  const snapshot = dashboard.liveDevSnapshot || {};
  const live = Number(snapshot.live);
  const dev = Number(snapshot.dev);

  if (!snapshot.available || !Number.isFinite(live) || !Number.isFinite(dev)) {
    return `
      <div class="snapshot-panel empty-snapshot">
        <strong>No snapshot available for this date</strong>
        <span>${escapeHtml(formatDateOnly(dashboard.snapshotDate))}</span>
      </div>
    `;
  }

  const total = live + dev;

  if (total <= 0) {
    return `
      <div class="snapshot-panel empty-snapshot">
        <strong>No LIVE or DEV bugs for this date</strong>
        <span>${escapeHtml(formatDateOnly(dashboard.snapshotDate))}</span>
      </div>
    `;
  }

  const livePercent = live / total;
  const devPercent = dev / total;
  const radius = 88;
  const circumference = 2 * Math.PI * radius;
  const liveLength = circumference * livePercent;
  const devLength = circumference * devPercent;
  const liveLabel = getPieLabelPosition(livePercent / 2);
  const devLabel = getPieLabelPosition(livePercent + devPercent / 2);

  return `
    <div class="snapshot-pie-panel">
      <svg class="snapshot-pie-chart" viewBox="0 0 260 260" role="img" aria-label="LIVE versus DEV open bugs snapshot">
        <circle class="snapshot-pie-track" cx="130" cy="130" r="${radius}"></circle>
        <circle
          class="snapshot-pie-slice snapshot-pie-live"
          cx="130"
          cy="130"
          r="${radius}"
          stroke-dasharray="${round(liveLength)} ${round(circumference - liveLength)}"
          transform="rotate(-90 130 130)"
        ></circle>
        <circle
          class="snapshot-pie-slice snapshot-pie-dev"
          cx="130"
          cy="130"
          r="${radius}"
          stroke-dasharray="${round(devLength)} ${round(circumference - devLength)}"
          stroke-dashoffset="${round(-liveLength)}"
          transform="rotate(-90 130 130)"
        ></circle>
        ${renderSnapshotPieLabel(liveLabel, live, livePercent)}
        ${renderSnapshotPieLabel(devLabel, dev, devPercent)}
      </svg>
    </div>
  `;
}

function renderSnapshotPieLabel(position, value, percent) {
  return `
    <text class="snapshot-pie-label" x="${round(position.x)}" y="${round(position.y - 3)}" text-anchor="middle">${formatNumber(value)}</text>
    <text class="snapshot-pie-percent" x="${round(position.x)}" y="${round(position.y + 13)}" text-anchor="middle">${Math.round(percent * 1000) / 10}%</text>
  `;
}

function getPieLabelPosition(progress) {
  const angle = progress * Math.PI * 2 - Math.PI / 2;
  const labelRadius = 88;
  return {
    x: 130 + Math.cos(angle) * labelRadius,
    y: 130 + Math.sin(angle) * labelRadius,
  };
}

function renderBugCountBadge(value, url, label) {
  if (!url || !Number.isFinite(value)) {
    return "";
  }
  const formattedValue = label === "bugs"
    ? `${formatNumber(value)} bugs`
    : `${label}: ${formatNumber(value)}`;

  return `
    <a class="bug-count-badge" href="${escapeHtml(url)}" target="_blank" rel="noopener noreferrer" aria-label="Open matching Jira bugs">
      <span class="badge-dot" aria-hidden="true"></span>
      <span>${escapeHtml(formattedValue)}</span>
    </a>
  `;
}

function renderChartLegendPill(kind, label) {
  return `
    <span class="chart-legend-pill">
      <span class="chart-legend-dot chart-legend-dot-${escapeHtml(kind)}" aria-hidden="true"></span>
      <span>${escapeHtml(label)}</span>
    </span>
  `;
}

function renderSnapshotDashboard(dashboard) {
  if (!dashboard.snapshotAvailable) {
    return `
      <div class="snapshot-panel empty-snapshot">
        <strong>No snapshot available for this date</strong>
        <span>${escapeHtml(formatDateOnly(dashboard.snapshotDate))}</span>
      </div>
    `;
  }

  return `
    <div class="snapshot-panel">
      <span class="snapshot-label">Snapshot for ${escapeHtml(formatDateOnly(dashboard.snapshotDate))}</span>
      <strong>${formatNumber(dashboard.snapshotValue)}</strong>
      <span class="snapshot-caption">Total Open Bugs</span>
    </div>
  `;
}

function renderContextHeader(title, extraClass = "", options = {}) {
  const className = ["context-header", extraClass].filter(Boolean).join(" ");
  const showModeToggle = options.showModeToggle !== false;
  return `
    <section class="${escapeHtml(className)}">
      <div class="title-group page-title-only">
        <h1>${escapeHtml(title)}</h1>
      </div>
      <div class="action-strip">
        ${showModeToggle ? `
          <div class="segmented" role="group" aria-label="Environment">
            ${["DEV", "LIVE"].map((mode) => `
              <button class="${state.mode === mode ? "active" : ""}" data-action="set-mode" data-mode="${mode}">
                ${mode}
              </button>
            `).join("")}
          </div>
        ` : ""}
        <button class="icon-text-button" data-action="refresh">
          <i data-lucide="refresh-cw"></i>
          <span>Refresh</span>
        </button>
      </div>
    </section>
  `;
}

function renderViewingOptions() {
  const isTrend = state.dashboardOptions.view === "trend";
  const windowOptions = [
    ["1m", "1 month"],
    ["3m", "3 months"],
    ["6m", "6 months"],
    ["12m", "12 months"],
    ["3y", "3 years"],
  ];
  const overlayOptions = [
    ["no", "No"],
    ["yes", "Yes"],
  ];

  return `
    <section class="viewing-options" aria-label="Viewing options">
      <div class="viewing-group">
        <span class="control-label">View</span>
        <div class="segmented compact" role="group" aria-label="View mode">
          ${optionButton("view", "trend", "Trend")}
          ${optionButton("view", "snapshot", "Snapshot")}
        </div>
      </div>
      <div class="viewing-group ${isTrend ? "" : "is-disabled"}">
        <span class="control-label">Window</span>
        <div class="segmented compact window-control" role="group" aria-label="Trend window" aria-disabled="${isTrend ? "false" : "true"}">
          ${windowOptions.map(([value, label]) => optionButton("window", value, label, !isTrend)).join("")}
        </div>
      </div>
      <div class="viewing-group ${isTrend ? "is-disabled" : ""}">
        <span class="control-label">Date</span>
        <label class="date-control">
          <input
            type="date"
            value="${escapeHtml(state.dashboardOptions.snapshotDate)}"
            data-action="set-dashboard-date"
            ${isTrend ? "disabled" : ""}
          >
        </label>
      </div>
      <div class="viewing-group overlay-group ${isTrend ? "" : "is-disabled"}">
        <span class="control-label">Releases Info Overlay</span>
        <div class="segmented compact overlay-control" role="group" aria-label="Releases info overlay" aria-disabled="${isTrend ? "false" : "true"}">
          ${overlayOptions.map(([value, label]) => optionButton("releaseOverlay", value, label, !isTrend)).join("")}
        </div>
      </div>
    </section>
  `;
}

function optionButton(option, value, label, disabled = false) {
  const active = state.dashboardOptions[option] === value ? "active" : "";
  return `
    <button
      class="${active}"
      data-action="set-dashboard-option"
      data-option="${escapeHtml(option)}"
      data-value="${escapeHtml(value)}"
      ${disabled ? "disabled" : ""}
    >
      ${escapeHtml(label)}
    </button>
  `;
}

function renderSettings() {
  return `
    <section class="page-header settings-header">
      <div>
        <p class="eyebrow">Preferences</p>
        <h1>Settings</h1>
      </div>
    </section>
    <section class="settings-grid">
      <article class="settings-panel">
        <h2>Appearance</h2>
        <div class="segmented wide" role="group" aria-label="Appearance">
          ${settingButton("appearance", "system", "System")}
          ${settingButton("appearance", "light", "Light")}
          ${settingButton("appearance", "dark", "Dark")}
        </div>
      </article>
      <article class="settings-panel">
        <h2>Data refresh</h2>
        <div class="segmented wide" role="group" aria-label="Refresh rate">
          ${settingButton("refreshRate", "manual", "Manual")}
          ${settingButton("refreshRate", "15_minutes", "15 min")}
          ${settingButton("refreshRate", "30_minutes", "30 min")}
          ${settingButton("refreshRate", "60_minutes", "60 min")}
        </div>
      </article>
    </section>
  `;
}

function settingButton(setting, value, label) {
  const active = state.settings[setting] === value ? "active" : "";
  return `<button class="${active}" data-action="set-setting" data-setting="${setting}" data-value="${value}">${label}</button>`;
}

function statusDot(rating) {
  const normalized = String(rating || "").toLowerCase();
  const allowed = ["green", "yellow", "orange", "red"];
  if (!allowed.includes(normalized)) {
    return "";
  }

  return `<img class="status-dot" src="/assets/status/${normalized}.png" alt="${escapeHtml(rating)} rating" title="${escapeHtml(rating)}">`;
}

function renderLineChart(points, dashboard = {}) {
  const normalizedPoints = (points || [])
    .map((point) => ({
      date: point.date,
      value: Number(point.value ?? point.count),
    }))
    .filter((point) => /^\d{4}-\d{2}-\d{2}$/.test(String(point.date)) && Number.isFinite(point.value));

  if (!normalizedPoints.length) {
    return `<div class="empty-chart"></div>`;
  }

  const width = 920;
  const height = 380;
  const showReleaseOverlay = (
    dashboard.view === "trend"
    && state.dashboardOptions.releaseOverlay === "yes"
    && Array.isArray(dashboard.releaseMarkers)
    && dashboard.releaseMarkers.length > 0
  );
  const padding = {
    top: showReleaseOverlay ? 48 : 22,
    right: 26,
    bottom: 48,
    left: 58,
  };
  const plotWidth = width - padding.left - padding.right;
  const plotHeight = height - padding.top - padding.bottom;
  const rangeStart = parseDateOnly(dashboard.rangeStartDate || normalizedPoints[0].date);
  const rangeEnd = parseDateOnly(dashboard.rangeEndDate || normalizedPoints.at(-1).date);
  const startMs = rangeStart.getTime();
  const endMs = Math.max(startMs + dayMs(), rangeEnd.getTime());
  const maxValue = Math.max(...normalizedPoints.map((point) => point.value), 1);
  const yStep = niceChartStep(maxValue / 6);
  const yMax = Math.max(yStep, Math.ceil(maxValue / yStep) * yStep);
  const yTicks = [];

  for (let value = 0; value <= yMax; value += yStep) {
    yTicks.push(value);
  }

  const coordinates = normalizedPoints.map((point) => {
    const dateMs = parseDateOnly(point.date).getTime();
    const ratio = Math.min(1, Math.max(0, (dateMs - startMs) / (endMs - startMs)));
    const x = padding.left + ratio * plotWidth;
    const y = padding.top + (1 - point.value / yMax) * plotHeight;
    return { ...point, x, y };
  });
  const baselineY = padding.top + plotHeight;
  const line = coordinates.map((point) => `${round(point.x)},${round(point.y)}`).join(" ");
  const area = `${round(coordinates[0].x)},${baselineY} ${line} ${round(coordinates.at(-1).x)},${baselineY}`;
  const grid = yTicks.map((value) => {
    const y = padding.top + (1 - value / yMax) * plotHeight;
    return `
      <line class="chart-grid-line" x1="${padding.left}" y1="${round(y)}" x2="${width - padding.right}" y2="${round(y)}"></line>
      <text class="chart-axis-label" x="${padding.left - 12}" y="${round(y + 4)}" text-anchor="end">${formatNumber(value)}</text>
    `;
  }).join("");
  const monthTicks = buildMonthTicks(rangeStart, rangeEnd).map((tick) => {
    const ratio = Math.min(1, Math.max(0, (tick.getTime() - startMs) / (endMs - startMs)));
    const x = padding.left + ratio * plotWidth;
    return `<text class="chart-axis-label" x="${round(x)}" y="${height - 16}" text-anchor="middle">${formatMonth(tick)}</text>`;
  }).join("");
  const releaseOverlay = showReleaseOverlay
    ? renderReleaseOverlay(dashboard.releaseMarkers, {
      width,
      padding,
      plotWidth,
      baselineY,
      startMs,
      endMs,
    })
    : "";
  const hoverPoints = coordinates.map((point, index) => {
    const previousX = index === 0 ? padding.left : (coordinates[index - 1].x + point.x) / 2;
    const nextX = index === coordinates.length - 1 ? width - padding.right : (point.x + coordinates[index + 1].x) / 2;
    const hitX = Math.max(padding.left, previousX);
    const hitWidth = Math.max(10, Math.min(width - padding.right, nextX) - hitX);
    const tooltipWidth = 174;
    const tooltipHeight = 44;
    const tooltipX = Math.min(width - padding.right - tooltipWidth, Math.max(padding.left, point.x - tooltipWidth / 2));
    const tooltipY = Math.max(padding.top + 4, point.y - 58);

    return `
      <g class="chart-hover-point">
        <rect class="chart-hitbox" x="${round(hitX)}" y="${padding.top}" width="${round(hitWidth)}" height="${plotHeight}"></rect>
        <circle class="chart-marker" cx="${round(point.x)}" cy="${round(point.y)}" r="5"></circle>
        <g class="chart-tooltip" transform="translate(${round(tooltipX)} ${round(tooltipY)})">
          <rect width="${tooltipWidth}" height="${tooltipHeight}" rx="8"></rect>
          <text class="chart-tooltip-date" x="12" y="17">${escapeHtml(formatTooltipDate(point.date))}</text>
          <text class="chart-tooltip-count" x="12" y="34">Total Bugs: ${formatNumber(point.value)}</text>
        </g>
      </g>
    `;
  }).join("");
  const singlePointMarker = coordinates.length === 1
    ? `<circle class="chart-single-marker" cx="${round(coordinates[0].x)}" cy="${round(coordinates[0].y)}" r="5"></circle>`
    : "";

  return `
    <svg class="line-chart bug-line-chart" viewBox="0 0 ${width} ${height}" role="img" aria-label="Total open bugs trend">
      ${grid}
      <line class="chart-axis" x1="${padding.left}" y1="${baselineY}" x2="${width - padding.right}" y2="${baselineY}"></line>
      <polygon class="chart-area" points="${area}"></polygon>
      ${releaseOverlay}
      <polyline class="chart-line" points="${line}"></polyline>
      ${singlePointMarker}
      ${monthTicks}
      ${hoverPoints}
    </svg>
  `;
}

function renderFixQualityRateChart(points, dashboard = {}) {
  const normalizedPoints = (points || [])
    .map((point) => ({
      date: point.date,
      value: hasMetricValue(point.reopenedRatePct) ? Number(point.reopenedRatePct) : null,
      reopenedCount: Number(point.reopenedCount),
      closedCount: Number(point.closedCount),
    }))
    .filter((point) => /^\d{4}-\d{2}-\d{2}$/.test(String(point.date)) && hasMetricValue(point.value));
  const maxRate = Math.max(100, ...normalizedPoints.map((point) => Number(point.value)));
  const yStep = maxRate > 100 ? niceChartStep(maxRate / 5) : 20;
  const yMax = Math.max(100, Math.ceil(maxRate / yStep) * yStep);

  return renderAmberMetricLineChart(normalizedPoints, dashboard, {
    ariaLabel: "Daily re-opened defects rate trend",
    yMax,
    yStep,
    axisFormatter: formatPercentAxis,
    tooltipWidth: 220,
    tooltipHeight: 44,
    tooltipLines: (point) => [
      `Reopened rate: ${formatPercent(point.value)}`,
    ],
  });
}

function renderFixQualityTimeChart(points, dashboard = {}) {
  const normalizedPoints = (points || [])
    .map((point) => ({
      date: point.date,
      value: hasMetricValue(point.averageTimeToReopenHours) ? Number(point.averageTimeToReopenHours) : null,
      analysed: Number(point.reopenedIssuesAnalysedCount),
    }))
    .filter((point) => (
      /^\d{4}-\d{2}-\d{2}$/.test(String(point.date))
      && hasMetricValue(point.value)
      && Number.isFinite(point.analysed)
      && point.analysed > 0
    ));

  if (!normalizedPoints.length) {
    return renderEmptyChartMessage("No reopened issues in this window");
  }

  return renderAmberMetricLineChart(normalizedPoints, dashboard, {
    ariaLabel: "Average time to re-open trend",
    axisFormatter: formatDurationHours,
    valueFormatter: formatDurationHours,
    tooltipWidth: 254,
    tooltipHeight: 62,
    tooltipLines: (point) => [
      `Average time to re-open: ${formatDurationHours(point.value)}`,
      `Based on ${formatNumber(point.analysed)} reopened issues`,
    ],
  });
}

function renderAmberMetricLineChart(points, dashboard = {}, options = {}) {
  const normalizedPoints = (points || [])
    .filter((point) => /^\d{4}-\d{2}-\d{2}$/.test(String(point.date)) && hasMetricValue(point.value));

  if (!normalizedPoints.length) {
    return `<div class="empty-chart"></div>`;
  }

  const width = 920;
  const height = 380;
  const showReleaseOverlay = Boolean(
    options.showReleaseOverlay
    && dashboard.view === "trend"
    && state.dashboardOptions.releaseOverlay === "yes"
    && Array.isArray(dashboard.releaseMarkers)
    && dashboard.releaseMarkers.length > 0
  );
  const padding = {
    top: showReleaseOverlay ? 48 : 22,
    right: 26,
    bottom: 48,
    left: 58,
  };
  const plotWidth = width - padding.left - padding.right;
  const plotHeight = height - padding.top - padding.bottom;
  const rangeStart = parseDateOnly(dashboard.rangeStartDate || normalizedPoints[0].date);
  const rangeEnd = parseDateOnly(dashboard.rangeEndDate || normalizedPoints.at(-1).date);
  const startMs = rangeStart.getTime();
  const endMs = Math.max(startMs + dayMs(), rangeEnd.getTime());
  const maxValue = Math.max(...normalizedPoints.map((point) => Number(point.value)), 1);
  const yStep = options.yStep || niceChartStep(maxValue / 6);
  const yMax = options.yMax || Math.max(yStep, Math.ceil(maxValue / yStep) * yStep);
  const yTicks = [];
  const axisFormatter = options.axisFormatter || formatNumber;

  for (let value = 0; value <= yMax; value += yStep) {
    yTicks.push(value);
  }

  const coordinates = normalizedPoints.map((point) => {
    const dateMs = parseDateOnly(point.date).getTime();
    const ratio = Math.min(1, Math.max(0, (dateMs - startMs) / (endMs - startMs)));
    const x = padding.left + ratio * plotWidth;
    const y = padding.top + (1 - Number(point.value) / yMax) * plotHeight;
    return { ...point, x, y };
  });
  const baselineY = padding.top + plotHeight;
  const line = coordinates.map((point) => `${round(point.x)},${round(point.y)}`).join(" ");
  const area = `${round(coordinates[0].x)},${baselineY} ${line} ${round(coordinates.at(-1).x)},${baselineY}`;
  const grid = yTicks.map((value) => {
    const y = padding.top + (1 - value / yMax) * plotHeight;
    return `
      <line class="chart-grid-line" x1="${padding.left}" y1="${round(y)}" x2="${width - padding.right}" y2="${round(y)}"></line>
      <text class="chart-axis-label" x="${padding.left - 12}" y="${round(y + 4)}" text-anchor="end">${escapeHtml(axisFormatter(value))}</text>
    `;
  }).join("");
  const monthTicks = buildMonthTicks(rangeStart, rangeEnd).map((tick) => {
    const ratio = Math.min(1, Math.max(0, (tick.getTime() - startMs) / (endMs - startMs)));
    const x = padding.left + ratio * plotWidth;
    return `<text class="chart-axis-label" x="${round(x)}" y="${height - 16}" text-anchor="middle">${formatMonth(tick)}</text>`;
  }).join("");
  const releaseOverlay = showReleaseOverlay
    ? renderReleaseOverlay(dashboard.releaseMarkers, {
      width,
      padding,
      plotWidth,
      baselineY,
      startMs,
      endMs,
    })
    : "";
  const hoverPoints = coordinates.map((point, index) => {
    const previousX = index === 0 ? padding.left : (coordinates[index - 1].x + point.x) / 2;
    const nextX = index === coordinates.length - 1 ? width - padding.right : (point.x + coordinates[index + 1].x) / 2;
    const hitX = Math.max(padding.left, previousX);
    const hitWidth = Math.max(10, Math.min(width - padding.right, nextX) - hitX);
    const tooltipWidth = options.tooltipWidth || 210;
    const tooltipHeight = options.tooltipHeight || 44;
    const tooltipX = Math.min(width - padding.right - tooltipWidth, Math.max(padding.left, point.x - tooltipWidth / 2));
    const tooltipY = Math.max(padding.top + 4, point.y - tooltipHeight - 14);
    const tooltipLines = typeof options.tooltipLines === "function"
      ? options.tooltipLines(point)
      : [`Value: ${formatNumber(point.value)}`];

    return `
      <g class="chart-hover-point">
        <rect class="chart-hitbox" x="${round(hitX)}" y="${padding.top}" width="${round(hitWidth)}" height="${plotHeight}"></rect>
        <circle class="chart-marker" cx="${round(point.x)}" cy="${round(point.y)}" r="5"></circle>
        <g class="chart-tooltip" transform="translate(${round(tooltipX)} ${round(tooltipY)})">
          <rect width="${tooltipWidth}" height="${tooltipHeight}" rx="8"></rect>
          <text class="chart-tooltip-date" x="12" y="17">${escapeHtml(formatTooltipDate(point.date))}</text>
          ${tooltipLines.map((lineText, lineIndex) => (
            `<text class="chart-tooltip-count" x="12" y="${34 + lineIndex * 15}">${escapeHtml(lineText)}</text>`
          )).join("")}
        </g>
      </g>
    `;
  }).join("");
  const singlePointMarker = coordinates.length === 1
    ? `<circle class="chart-single-marker" cx="${round(coordinates[0].x)}" cy="${round(coordinates[0].y)}" r="5"></circle>`
    : "";

  return `
    <svg class="line-chart bug-line-chart fix-quality-line-chart" viewBox="0 0 ${width} ${height}" role="img" aria-label="${escapeHtml(options.ariaLabel || "Fix quality trend")}">
      ${grid}
      <line class="chart-axis" x1="${padding.left}" y1="${baselineY}" x2="${width - padding.right}" y2="${baselineY}"></line>
      <polygon class="chart-area" points="${area}"></polygon>
      ${releaseOverlay}
      <polyline class="chart-line" points="${line}"></polyline>
      ${singlePointMarker}
      ${monthTicks}
      ${hoverPoints}
    </svg>
  `;
}

function renderLiveDevOpenBugsChart(points, dashboard = {}) {
  const normalizedPoints = (points || [])
    .map((point) => ({
      date: point.date,
      live: Number(point.live),
      dev: Number(point.dev),
    }))
    .filter((point) => (
      /^\d{4}-\d{2}-\d{2}$/.test(String(point.date))
      && Number.isFinite(point.live)
      && Number.isFinite(point.dev)
    ));

  if (!normalizedPoints.length) {
    return `<div class="empty-chart"></div>`;
  }

  const width = 920;
  const height = 380;
  const showReleaseOverlay = (
    dashboard.view === "trend"
    && state.dashboardOptions.releaseOverlay === "yes"
    && Array.isArray(dashboard.releaseMarkers)
    && dashboard.releaseMarkers.length > 0
  );
  const padding = {
    top: showReleaseOverlay ? 48 : 22,
    right: 26,
    bottom: 48,
    left: 58,
  };
  const plotWidth = width - padding.left - padding.right;
  const plotHeight = height - padding.top - padding.bottom;
  const rangeStart = parseDateOnly(dashboard.rangeStartDate || normalizedPoints[0].date);
  const rangeEnd = parseDateOnly(dashboard.rangeEndDate || normalizedPoints.at(-1).date);
  const startMs = rangeStart.getTime();
  const endMs = Math.max(startMs + dayMs(), rangeEnd.getTime());
  const maxValue = Math.max(...normalizedPoints.map((point) => point.live + point.dev), 1);
  const yStep = niceChartStep(maxValue / 6);
  const yMax = Math.max(yStep, Math.ceil(maxValue / yStep) * yStep);
  const yTicks = [];

  for (let value = 0; value <= yMax; value += yStep) {
    yTicks.push(value);
  }

  const coordinates = normalizedPoints.map((point) => {
    const dateMs = parseDateOnly(point.date).getTime();
    const ratio = Math.min(1, Math.max(0, (dateMs - startMs) / (endMs - startMs)));
    const x = padding.left + ratio * plotWidth;
    const liveY = padding.top + (1 - point.live / yMax) * plotHeight;
    const total = point.live + point.dev;
    const totalY = padding.top + (1 - total / yMax) * plotHeight;
    return { ...point, total, x, liveY, totalY };
  });
  const baselineY = padding.top + plotHeight;
  const liveLine = coordinates.map((point) => `${round(point.x)},${round(point.liveY)}`).join(" ");
  const devLine = coordinates.map((point) => `${round(point.x)},${round(point.totalY)}`).join(" ");
  const liveArea = `${round(coordinates[0].x)},${baselineY} ${liveLine} ${round(coordinates.at(-1).x)},${baselineY}`;
  const devArea = `${devLine} ${[...coordinates].reverse().map((point) => `${round(point.x)},${round(point.liveY)}`).join(" ")}`;
  const grid = yTicks.map((value) => {
    const y = padding.top + (1 - value / yMax) * plotHeight;
    return `
      <line class="chart-grid-line" x1="${padding.left}" y1="${round(y)}" x2="${width - padding.right}" y2="${round(y)}"></line>
      <text class="chart-axis-label" x="${padding.left - 12}" y="${round(y + 4)}" text-anchor="end">${formatNumber(value)}</text>
    `;
  }).join("");
  const monthTicks = buildMonthTicks(rangeStart, rangeEnd).map((tick) => {
    const ratio = Math.min(1, Math.max(0, (tick.getTime() - startMs) / (endMs - startMs)));
    const x = padding.left + ratio * plotWidth;
    return `<text class="chart-axis-label" x="${round(x)}" y="${height - 16}" text-anchor="middle">${formatMonth(tick)}</text>`;
  }).join("");
  const releaseOverlay = showReleaseOverlay
    ? renderReleaseOverlay(dashboard.releaseMarkers, {
      width,
      padding,
      plotWidth,
      baselineY,
      startMs,
      endMs,
    })
    : "";
  const hoverPoints = coordinates.map((point, index) => {
    const previousX = index === 0 ? padding.left : (coordinates[index - 1].x + point.x) / 2;
    const nextX = index === coordinates.length - 1 ? width - padding.right : (point.x + coordinates[index + 1].x) / 2;
    const hitX = Math.max(padding.left, previousX);
    const hitWidth = Math.max(10, Math.min(width - padding.right, nextX) - hitX);
    const tooltipWidth = 196;
    const tooltipHeight = 62;
    const tooltipX = Math.min(width - padding.right - tooltipWidth, Math.max(padding.left, point.x - tooltipWidth / 2));
    const tooltipY = Math.max(padding.top + 4, point.totalY - 76);

    return `
      <g class="chart-hover-point">
        <rect class="chart-hitbox" x="${round(hitX)}" y="${padding.top}" width="${round(hitWidth)}" height="${plotHeight}"></rect>
        <circle class="chart-marker chart-marker-dev" cx="${round(point.x)}" cy="${round(point.totalY)}" r="5"></circle>
        <circle class="chart-marker chart-marker-live" cx="${round(point.x)}" cy="${round(point.liveY)}" r="5"></circle>
        <g class="chart-tooltip" transform="translate(${round(tooltipX)} ${round(tooltipY)})">
          <rect width="${tooltipWidth}" height="${tooltipHeight}" rx="8"></rect>
          <text class="chart-tooltip-date" x="12" y="17">${escapeHtml(formatTooltipDate(point.date))}</text>
          <text class="chart-tooltip-count" x="12" y="34">Live: ${formatNumber(point.live)}</text>
          <text class="chart-tooltip-count" x="12" y="51">Development: ${formatNumber(point.dev)}</text>
        </g>
      </g>
    `;
  }).join("");

  return `
    <svg class="line-chart live-dev-chart" viewBox="0 0 ${width} ${height}" role="img" aria-label="Live versus development open bugs trend">
      ${grid}
      <line class="chart-axis" x1="${padding.left}" y1="${baselineY}" x2="${width - padding.right}" y2="${baselineY}"></line>
      <polygon class="chart-dev-area" points="${devArea}"></polygon>
      <polygon class="chart-live-area" points="${liveArea}"></polygon>
      ${releaseOverlay}
      <polyline class="chart-dev-line" points="${devLine}"></polyline>
      <polyline class="chart-live-line" points="${liveLine}"></polyline>
      ${monthTicks}
      ${hoverPoints}
    </svg>
  `;
}

function renderCreatedResolvedChart(points, dashboard = {}) {
  const normalizedPoints = (points || [])
    .map((point) => ({
      date: point.date,
      created: Number(point.created),
      resolved: Number(point.resolved),
    }))
    .filter((point) => (
      /^\d{4}-\d{2}-\d{2}$/.test(String(point.date))
      && Number.isFinite(point.created)
      && Number.isFinite(point.resolved)
    ));

  if (!normalizedPoints.length) {
    return `<div class="empty-chart"></div>`;
  }

  const width = 920;
  const height = 380;
  const padding = {
    top: 22,
    right: 26,
    bottom: 48,
    left: 58,
  };
  const plotWidth = width - padding.left - padding.right;
  const plotHeight = height - padding.top - padding.bottom;
  const rangeStart = parseDateOnly(dashboard.rangeStartDate || normalizedPoints[0].date);
  const rangeEnd = parseDateOnly(dashboard.rangeEndDate || normalizedPoints.at(-1).date);
  const startMs = rangeStart.getTime();
  const endMs = Math.max(startMs + dayMs(), rangeEnd.getTime());
  const maxValue = Math.max(...normalizedPoints.flatMap((point) => [point.created, point.resolved]), 1);
  const yStep = niceChartStep(maxValue / 6);
  const yMax = Math.max(yStep, Math.ceil(maxValue / yStep) * yStep);
  const yTicks = [];

  for (let value = 0; value <= yMax; value += yStep) {
    yTicks.push(value);
  }

  const coordinates = normalizedPoints.map((point) => {
    const dateMs = parseDateOnly(point.date).getTime();
    const ratio = Math.min(1, Math.max(0, (dateMs - startMs) / (endMs - startMs)));
    const x = padding.left + ratio * plotWidth;
    const createdY = padding.top + (1 - point.created / yMax) * plotHeight;
    const resolvedY = padding.top + (1 - point.resolved / yMax) * plotHeight;
    return { ...point, x, createdY, resolvedY };
  });
  const baselineY = padding.top + plotHeight;
  const createdLine = coordinates.map((point) => `${round(point.x)},${round(point.createdY)}`).join(" ");
  const resolvedLine = coordinates.map((point) => `${round(point.x)},${round(point.resolvedY)}`).join(" ");
  const areaSegments = renderCreatedResolvedAreaSegments(coordinates);
  const grid = yTicks.map((value) => {
    const y = padding.top + (1 - value / yMax) * plotHeight;
    return `
      <line class="chart-grid-line" x1="${padding.left}" y1="${round(y)}" x2="${width - padding.right}" y2="${round(y)}"></line>
      <text class="chart-axis-label" x="${padding.left - 12}" y="${round(y + 4)}" text-anchor="end">${formatNumber(value)}</text>
    `;
  }).join("");
  const monthTicks = buildMonthTicks(rangeStart, rangeEnd).map((tick) => {
    const ratio = Math.min(1, Math.max(0, (tick.getTime() - startMs) / (endMs - startMs)));
    const x = padding.left + ratio * plotWidth;
    return `<text class="chart-axis-label" x="${round(x)}" y="${height - 16}" text-anchor="middle">${formatMonth(tick)}</text>`;
  }).join("");
  const hoverPoints = coordinates.map((point, index) => {
    const previousX = index === 0 ? padding.left : (coordinates[index - 1].x + point.x) / 2;
    const nextX = index === coordinates.length - 1 ? width - padding.right : (point.x + coordinates[index + 1].x) / 2;
    const hitX = Math.max(padding.left, previousX);
    const hitWidth = Math.max(10, Math.min(width - padding.right, nextX) - hitX);
    const tooltipWidth = 190;
    const tooltipHeight = 62;
    const topY = Math.min(point.createdY, point.resolvedY);
    const tooltipX = Math.min(width - padding.right - tooltipWidth, Math.max(padding.left, point.x - tooltipWidth / 2));
    const tooltipY = Math.max(padding.top + 4, topY - 76);

    return `
      <g class="chart-hover-point">
        <rect class="chart-hitbox" x="${round(hitX)}" y="${padding.top}" width="${round(hitWidth)}" height="${plotHeight}"></rect>
        <circle class="chart-marker chart-marker-created" cx="${round(point.x)}" cy="${round(point.createdY)}" r="5"></circle>
        <circle class="chart-marker chart-marker-resolved" cx="${round(point.x)}" cy="${round(point.resolvedY)}" r="5"></circle>
        <g class="chart-tooltip" transform="translate(${round(tooltipX)} ${round(tooltipY)})">
          <rect width="${tooltipWidth}" height="${tooltipHeight}" rx="8"></rect>
          <text class="chart-tooltip-date" x="12" y="17">${escapeHtml(formatTooltipDate(point.date))}</text>
          <text class="chart-tooltip-count" x="12" y="34">Created: ${formatNumber(point.created)}</text>
          <text class="chart-tooltip-count" x="12" y="51">Resolved: ${formatNumber(point.resolved)}</text>
        </g>
      </g>
    `;
  }).join("");

  return `
    <svg class="line-chart created-resolved-chart" viewBox="0 0 ${width} ${height}" role="img" aria-label="Created versus resolved bugs trend">
      ${grid}
      <line class="chart-axis" x1="${padding.left}" y1="${baselineY}" x2="${width - padding.right}" y2="${baselineY}"></line>
      ${areaSegments}
      <polyline class="chart-created-line" points="${createdLine}"></polyline>
      <polyline class="chart-resolved-line" points="${resolvedLine}"></polyline>
      ${monthTicks}
      ${hoverPoints}
    </svg>
  `;
}

function renderCreatedResolvedAreaSegments(coordinates) {
  return coordinates.slice(1).map((point, index) => {
    const previous = coordinates[index];
    const createdIsHigher = ((previous.created + point.created) / 2) >= ((previous.resolved + point.resolved) / 2);
    const points = [
      `${round(previous.x)},${round(previous.createdY)}`,
      `${round(point.x)},${round(point.createdY)}`,
      `${round(point.x)},${round(point.resolvedY)}`,
      `${round(previous.x)},${round(previous.resolvedY)}`,
    ].join(" ");

    return `<polygon class="${createdIsHigher ? "chart-created-area" : "chart-resolved-area"}" points="${points}"></polygon>`;
  }).join("");
}

function renderCycleTimeLineChart(points, dashboard = {}) {
  const normalizedPoints = (points || [])
    .map((point) => ({
      date: point.date,
      value: Number(point.overall),
    }))
    .filter((point) => /^\d{4}-\d{2}-\d{2}$/.test(String(point.date)) && Number.isFinite(point.value));

  if (!normalizedPoints.length) {
    return `<div class="empty-chart"></div>`;
  }

  const width = 920;
  const height = 380;
  const padding = {
    top: 22,
    right: 26,
    bottom: 48,
    left: 58,
  };
  const plotWidth = width - padding.left - padding.right;
  const plotHeight = height - padding.top - padding.bottom;
  const rangeStart = parseDateOnly(dashboard.rangeStartDate || normalizedPoints[0].date);
  const rangeEnd = parseDateOnly(dashboard.rangeEndDate || normalizedPoints.at(-1).date);
  const startMs = rangeStart.getTime();
  const endMs = Math.max(startMs + dayMs(), rangeEnd.getTime());
  const maxValue = Math.max(...normalizedPoints.map((point) => point.value), 1);
  const yStep = niceChartStep(maxValue / 6);
  const yMax = Math.max(yStep, Math.ceil(maxValue / yStep) * yStep);
  const yTicks = [];

  for (let value = 0; value <= yMax; value += yStep) {
    yTicks.push(value);
  }

  const coordinates = normalizedPoints.map((point) => {
    const dateMs = parseDateOnly(point.date).getTime();
    const ratio = Math.min(1, Math.max(0, (dateMs - startMs) / (endMs - startMs)));
    const x = padding.left + ratio * plotWidth;
    const y = padding.top + (1 - point.value / yMax) * plotHeight;
    return { ...point, x, y };
  });
  const baselineY = padding.top + plotHeight;
  const line = coordinates.map((point) => `${round(point.x)},${round(point.y)}`).join(" ");
  const area = `${round(coordinates[0].x)},${baselineY} ${line} ${round(coordinates.at(-1).x)},${baselineY}`;
  const grid = yTicks.map((value) => {
    const y = padding.top + (1 - value / yMax) * plotHeight;
    return `
      <line class="chart-grid-line" x1="${padding.left}" y1="${round(y)}" x2="${width - padding.right}" y2="${round(y)}"></line>
      <text class="chart-axis-label" x="${padding.left - 12}" y="${round(y + 4)}" text-anchor="end">${formatDays(value)}</text>
    `;
  }).join("");
  const monthTicks = buildMonthTicks(rangeStart, rangeEnd).map((tick) => {
    const ratio = Math.min(1, Math.max(0, (tick.getTime() - startMs) / (endMs - startMs)));
    const x = padding.left + ratio * plotWidth;
    return `<text class="chart-axis-label" x="${round(x)}" y="${height - 16}" text-anchor="middle">${formatMonth(tick)}</text>`;
  }).join("");
  const hoverPoints = coordinates.map((point, index) => {
    const previousX = index === 0 ? padding.left : (coordinates[index - 1].x + point.x) / 2;
    const nextX = index === coordinates.length - 1 ? width - padding.right : (point.x + coordinates[index + 1].x) / 2;
    const hitX = Math.max(padding.left, previousX);
    const hitWidth = Math.max(10, Math.min(width - padding.right, nextX) - hitX);
    const tooltipWidth = 204;
    const tooltipHeight = 44;
    const tooltipX = Math.min(width - padding.right - tooltipWidth, Math.max(padding.left, point.x - tooltipWidth / 2));
    const tooltipY = Math.max(padding.top + 4, point.y - 58);

    return `
      <g class="chart-hover-point">
        <rect class="chart-hitbox" x="${round(hitX)}" y="${padding.top}" width="${round(hitWidth)}" height="${plotHeight}"></rect>
        <circle class="chart-marker chart-marker-cycle" cx="${round(point.x)}" cy="${round(point.y)}" r="5"></circle>
        <g class="chart-tooltip" transform="translate(${round(tooltipX)} ${round(tooltipY)})">
          <rect width="${tooltipWidth}" height="${tooltipHeight}" rx="8"></rect>
          <text class="chart-tooltip-date" x="12" y="17">${escapeHtml(formatTooltipDate(point.date))}</text>
          <text class="chart-tooltip-count" x="12" y="34">Avg Cycle Time: ${escapeHtml(formatDays(point.value))}</text>
        </g>
      </g>
    `;
  }).join("");

  return `
    <svg class="line-chart cycle-time-chart" viewBox="0 0 ${width} ${height}" role="img" aria-label="Average cycle time trend">
      ${grid}
      <line class="chart-axis" x1="${padding.left}" y1="${baselineY}" x2="${width - padding.right}" y2="${baselineY}"></line>
      <polygon class="chart-cycle-area" points="${area}"></polygon>
      <polyline class="chart-cycle-line" points="${line}"></polyline>
      ${monthTicks}
      ${hoverPoints}
    </svg>
  `;
}

function renderCycleTimePriorityChart(points, dashboard = {}) {
  const buckets = getCyclePriorityBuckets(dashboard);
  const normalizedPoints = (points || [])
    .map((point) => ({
      date: point.date,
      ...Object.fromEntries(buckets.map((bucket) => {
        const value = Number(point[bucket.key]);
        return [bucket.key, Number.isFinite(value) ? value : null];
      })),
    }))
    .filter((point) => /^\d{4}-\d{2}-\d{2}$/.test(String(point.date)));
  const allValues = normalizedPoints.flatMap((point) => (
    buckets.map((bucket) => point[bucket.key]).filter(Number.isFinite)
  ));

  if (!normalizedPoints.length || !allValues.length) {
    return `<div class="empty-chart"></div>`;
  }

  const width = 920;
  const height = 380;
  const padding = {
    top: 22,
    right: 26,
    bottom: 48,
    left: 58,
  };
  const plotWidth = width - padding.left - padding.right;
  const plotHeight = height - padding.top - padding.bottom;
  const rangeStart = parseDateOnly(dashboard.rangeStartDate || normalizedPoints[0].date);
  const rangeEnd = parseDateOnly(dashboard.rangeEndDate || normalizedPoints.at(-1).date);
  const startMs = rangeStart.getTime();
  const endMs = Math.max(startMs + dayMs(), rangeEnd.getTime());
  const maxValue = Math.max(...allValues, 1);
  const yStep = niceChartStep(maxValue / 6);
  const yMax = Math.max(yStep, Math.ceil(maxValue / yStep) * yStep);
  const yTicks = [];

  for (let value = 0; value <= yMax; value += yStep) {
    yTicks.push(value);
  }

  const coordinates = normalizedPoints.map((point) => {
    const dateMs = parseDateOnly(point.date).getTime();
    const ratio = Math.min(1, Math.max(0, (dateMs - startMs) / (endMs - startMs)));
    const x = padding.left + ratio * plotWidth;
    const yByBucket = Object.fromEntries(buckets.map((bucket) => {
      const value = point[bucket.key];
      const y = Number.isFinite(value)
        ? padding.top + (1 - value / yMax) * plotHeight
        : null;
      return [bucket.key, y];
    }));
    return { ...point, x, yByBucket };
  });
  const baselineY = padding.top + plotHeight;
  const grid = yTicks.map((value) => {
    const y = padding.top + (1 - value / yMax) * plotHeight;
    return `
      <line class="chart-grid-line" x1="${padding.left}" y1="${round(y)}" x2="${width - padding.right}" y2="${round(y)}"></line>
      <text class="chart-axis-label" x="${padding.left - 12}" y="${round(y + 4)}" text-anchor="end">${formatDays(value)}</text>
    `;
  }).join("");
  const monthTicks = buildMonthTicks(rangeStart, rangeEnd).map((tick) => {
    const ratio = Math.min(1, Math.max(0, (tick.getTime() - startMs) / (endMs - startMs)));
    const x = padding.left + ratio * plotWidth;
    return `<text class="chart-axis-label" x="${round(x)}" y="${height - 16}" text-anchor="middle">${formatMonth(tick)}</text>`;
  }).join("");
  const lines = buckets.map((bucket) => {
    const line = coordinates
      .filter((point) => Number.isFinite(point[bucket.key]))
      .map((point) => `${round(point.x)},${round(point.yByBucket[bucket.key])}`)
      .join(" ");

    return line
      ? `<polyline class="chart-cycle-priority-line chart-cycle-priority-line-${escapeHtml(bucket.className)}" points="${line}"></polyline>`
      : "";
  }).join("");
  const hoverPoints = coordinates.map((point, index) => {
    const previousX = index === 0 ? padding.left : (coordinates[index - 1].x + point.x) / 2;
    const nextX = index === coordinates.length - 1 ? width - padding.right : (point.x + coordinates[index + 1].x) / 2;
    const hitX = Math.max(padding.left, previousX);
    const hitWidth = Math.max(10, Math.min(width - padding.right, nextX) - hitX);
    const numericYs = buckets.map((bucket) => point.yByBucket[bucket.key]).filter(Number.isFinite);
    const topY = numericYs.length ? Math.min(...numericYs) : baselineY;
    const tooltipWidth = 190;
    const tooltipHeight = 34 + buckets.length * 15;
    const tooltipX = Math.min(width - padding.right - tooltipWidth, Math.max(padding.left, point.x - tooltipWidth / 2));
    const tooltipY = Math.max(padding.top + 4, topY - tooltipHeight - 14);

    return `
      <g class="chart-hover-point">
        <rect class="chart-hitbox" x="${round(hitX)}" y="${padding.top}" width="${round(hitWidth)}" height="${plotHeight}"></rect>
        ${buckets.map((bucket) => (
          Number.isFinite(point.yByBucket[bucket.key])
            ? `<circle class="chart-marker chart-marker-${escapeHtml(bucket.className)}" cx="${round(point.x)}" cy="${round(point.yByBucket[bucket.key])}" r="4"></circle>`
            : ""
        )).join("")}
        <g class="chart-tooltip" transform="translate(${round(tooltipX)} ${round(tooltipY)})">
          <rect width="${tooltipWidth}" height="${tooltipHeight}" rx="8"></rect>
          <text class="chart-tooltip-date" x="12" y="17">${escapeHtml(formatTooltipDate(point.date))}</text>
          ${buckets.map((bucket, bucketIndex) => (
            `<text class="chart-tooltip-count" x="12" y="${34 + bucketIndex * 15}">${escapeHtml(bucket.label)}: ${escapeHtml(formatNullableDays(point[bucket.key]))}</text>`
          )).join("")}
        </g>
      </g>
    `;
  }).join("");

  return `
    <svg class="line-chart cycle-time-priority-chart" viewBox="0 0 ${width} ${height}" role="img" aria-label="Cycle time by priority trend">
      ${grid}
      <line class="chart-axis" x1="${padding.left}" y1="${baselineY}" x2="${width - padding.right}" y2="${baselineY}"></line>
      ${lines}
      ${monthTicks}
      ${hoverPoints}
    </svg>
  `;
}

function renderAgeDistributionChart(points, dashboard = {}) {
  const normalizedPoints = (points || [])
    .map((point) => ({
      date: point.date,
      ...Object.fromEntries(ageBuckets.map((bucket) => [bucket.key, Number(point[bucket.key])])),
    }))
    .filter((point) => (
      /^\d{4}-\d{2}-\d{2}$/.test(String(point.date))
      && ageBuckets.every((bucket) => Number.isFinite(point[bucket.key]))
    ));

  if (!normalizedPoints.length) {
    return `<div class="empty-chart"></div>`;
  }

  const width = 920;
  const height = 380;
  const showReleaseOverlay = (
    dashboard.view === "trend"
    && state.dashboardOptions.releaseOverlay === "yes"
    && Array.isArray(dashboard.releaseMarkers)
    && dashboard.releaseMarkers.length > 0
  );
  const padding = {
    top: showReleaseOverlay ? 48 : 22,
    right: 26,
    bottom: 48,
    left: 58,
  };
  const plotWidth = width - padding.left - padding.right;
  const plotHeight = height - padding.top - padding.bottom;
  const rangeStart = parseDateOnly(dashboard.rangeStartDate || normalizedPoints[0].date);
  const rangeEnd = parseDateOnly(dashboard.rangeEndDate || normalizedPoints.at(-1).date);
  const startMs = rangeStart.getTime();
  const endMs = Math.max(startMs + dayMs(), rangeEnd.getTime());
  const maxValue = Math.max(...normalizedPoints.map((point) => getBucketTotal(point, ageBuckets)), 1);
  const yStep = niceChartStep(maxValue / 6);
  const yMax = Math.max(yStep, Math.ceil(maxValue / yStep) * yStep);
  const yTicks = [];

  for (let value = 0; value <= yMax; value += yStep) {
    yTicks.push(value);
  }

  const coordinates = normalizedPoints.map((point) => {
    const dateMs = parseDateOnly(point.date).getTime();
    const ratio = Math.min(1, Math.max(0, (dateMs - startMs) / (endMs - startMs)));
    const x = padding.left + ratio * plotWidth;
    let cumulative = 0;
    const layers = {};

    for (const bucket of ageBuckets) {
      const bottom = cumulative;
      cumulative += point[bucket.key];
      layers[bucket.key] = {
        bottom,
        top: cumulative,
        bottomY: padding.top + (1 - bottom / yMax) * plotHeight,
        topY: padding.top + (1 - cumulative / yMax) * plotHeight,
      };
    }

    return { ...point, x, total: cumulative, layers };
  });
  const baselineY = padding.top + plotHeight;
  const grid = yTicks.map((value) => {
    const y = padding.top + (1 - value / yMax) * plotHeight;
    return `
      <line class="chart-grid-line" x1="${padding.left}" y1="${round(y)}" x2="${width - padding.right}" y2="${round(y)}"></line>
      <text class="chart-axis-label" x="${padding.left - 12}" y="${round(y + 4)}" text-anchor="end">${formatNumber(value)}</text>
    `;
  }).join("");
  const monthTicks = buildMonthTicks(rangeStart, rangeEnd).map((tick) => {
    const ratio = Math.min(1, Math.max(0, (tick.getTime() - startMs) / (endMs - startMs)));
    const x = padding.left + ratio * plotWidth;
    return `<text class="chart-axis-label" x="${round(x)}" y="${height - 16}" text-anchor="middle">${formatMonth(tick)}</text>`;
  }).join("");
  const releaseOverlay = showReleaseOverlay
    ? renderReleaseOverlay(dashboard.releaseMarkers, {
      width,
      padding,
      plotWidth,
      baselineY,
      startMs,
      endMs,
    })
    : "";
  const areas = ageBuckets.map((bucket) => {
    const upper = coordinates.map((point) => `${round(point.x)},${round(point.layers[bucket.key].topY)}`).join(" ");
    const lower = [...coordinates].reverse().map((point) => `${round(point.x)},${round(point.layers[bucket.key].bottomY)}`).join(" ");
    return `<polygon class="chart-age-area chart-age-area-${escapeHtml(bucket.className)}" points="${upper} ${lower}"></polygon>`;
  }).join("");
  const lines = ageBuckets.map((bucket) => {
    const line = coordinates.map((point) => `${round(point.x)},${round(point.layers[bucket.key].topY)}`).join(" ");
    return `<polyline class="chart-age-line chart-age-line-${escapeHtml(bucket.className)}" points="${line}"></polyline>`;
  }).join("");
  const topBucket = ageBuckets.at(-1).key;
  const hoverPoints = coordinates.map((point, index) => {
    const previousX = index === 0 ? padding.left : (coordinates[index - 1].x + point.x) / 2;
    const nextX = index === coordinates.length - 1 ? width - padding.right : (point.x + coordinates[index + 1].x) / 2;
    const hitX = Math.max(padding.left, previousX);
    const hitWidth = Math.max(10, Math.min(width - padding.right, nextX) - hitX);
    const tooltipWidth = 204;
    const tooltipHeight = 98;
    const tooltipX = Math.min(width - padding.right - tooltipWidth, Math.max(padding.left, point.x - tooltipWidth / 2));
    const tooltipY = Math.max(padding.top + 4, point.layers[topBucket].topY - 112);

    return `
      <g class="chart-hover-point">
        <rect class="chart-hitbox" x="${round(hitX)}" y="${padding.top}" width="${round(hitWidth)}" height="${plotHeight}"></rect>
        <circle class="chart-marker chart-marker-age" cx="${round(point.x)}" cy="${round(point.layers[topBucket].topY)}" r="5"></circle>
        <g class="chart-tooltip" transform="translate(${round(tooltipX)} ${round(tooltipY)})">
          <rect width="${tooltipWidth}" height="${tooltipHeight}" rx="8"></rect>
          <text class="chart-tooltip-date" x="12" y="17">${escapeHtml(formatTooltipDate(point.date))}</text>
          ${ageBuckets.map((bucket, bucketIndex) => (
            `<text class="chart-tooltip-count" x="12" y="${34 + bucketIndex * 15}">${escapeHtml(bucket.label)}: ${formatNumber(point[bucket.key])}</text>`
          )).join("")}
          <text class="chart-tooltip-count" x="12" y="94">Total: ${formatNumber(point.total)}</text>
        </g>
      </g>
    `;
  }).join("");

  return `
    <svg class="line-chart age-distribution-chart" viewBox="0 0 ${width} ${height}" role="img" aria-label="Bugs by age distribution trend">
      ${grid}
      <line class="chart-axis" x1="${padding.left}" y1="${baselineY}" x2="${width - padding.right}" y2="${baselineY}"></line>
      ${areas}
      ${releaseOverlay}
      ${lines}
      ${monthTicks}
      ${hoverPoints}
    </svg>
  `;
}

function renderPriorityAgeTrendChart(points, dashboard = {}) {
  const priorities = getPriorityAgePriorities(dashboard);
  const normalizedPoints = (points || [])
    .map((point) => ({
      date: point.date,
      ...Object.fromEntries(priorities.map((priority) => [priority.key, Number(point[priority.key])])),
    }))
    .filter((point) => (
      /^\d{4}-\d{2}-\d{2}$/.test(String(point.date))
      && priorities.every((priority) => Number.isFinite(point[priority.key]))
    ));

  if (!normalizedPoints.length) {
    return `<div class="empty-chart"></div>`;
  }

  const width = 920;
  const height = 380;
  const showReleaseOverlay = (
    dashboard.view === "trend"
    && state.dashboardOptions.releaseOverlay === "yes"
    && Array.isArray(dashboard.releaseMarkers)
    && dashboard.releaseMarkers.length > 0
  );
  const padding = {
    top: showReleaseOverlay ? 48 : 22,
    right: 26,
    bottom: 48,
    left: 58,
  };
  const plotWidth = width - padding.left - padding.right;
  const plotHeight = height - padding.top - padding.bottom;
  const rangeStart = parseDateOnly(dashboard.rangeStartDate || normalizedPoints[0].date);
  const rangeEnd = parseDateOnly(dashboard.rangeEndDate || normalizedPoints.at(-1).date);
  const startMs = rangeStart.getTime();
  const endMs = Math.max(startMs + dayMs(), rangeEnd.getTime());
  const maxValue = Math.max(...normalizedPoints.flatMap((point) => priorities.map((priority) => point[priority.key])), 1);
  const yStep = niceChartStep(maxValue / 6);
  const yMax = Math.max(yStep, Math.ceil(maxValue / yStep) * yStep);
  const yTicks = [];

  for (let value = 0; value <= yMax; value += yStep) {
    yTicks.push(value);
  }

  const coordinates = normalizedPoints.map((point) => {
    const dateMs = parseDateOnly(point.date).getTime();
    const ratio = Math.min(1, Math.max(0, (dateMs - startMs) / (endMs - startMs)));
    const x = padding.left + ratio * plotWidth;
    const yByPriority = Object.fromEntries(priorities.map((priority) => {
      const value = point[priority.key];
      return [priority.key, padding.top + (1 - value / yMax) * plotHeight];
    }));
    return { ...point, x, yByPriority };
  });
  const baselineY = padding.top + plotHeight;
  const grid = yTicks.map((value) => {
    const y = padding.top + (1 - value / yMax) * plotHeight;
    return `
      <line class="chart-grid-line" x1="${padding.left}" y1="${round(y)}" x2="${width - padding.right}" y2="${round(y)}"></line>
      <text class="chart-axis-label" x="${padding.left - 12}" y="${round(y + 4)}" text-anchor="end">${formatNumber(value)}</text>
    `;
  }).join("");
  const monthTicks = buildMonthTicks(rangeStart, rangeEnd).map((tick) => {
    const ratio = Math.min(1, Math.max(0, (tick.getTime() - startMs) / (endMs - startMs)));
    const x = padding.left + ratio * plotWidth;
    return `<text class="chart-axis-label" x="${round(x)}" y="${height - 16}" text-anchor="middle">${formatMonth(tick)}</text>`;
  }).join("");
  const releaseOverlay = showReleaseOverlay
    ? renderReleaseOverlay(dashboard.releaseMarkers, {
      width,
      padding,
      plotWidth,
      baselineY,
      startMs,
      endMs,
    })
    : "";
  const lines = priorities.map((priority) => {
    const line = coordinates.map((point) => `${round(point.x)},${round(point.yByPriority[priority.key])}`).join(" ");
    return `<polyline class="chart-priority-age-line chart-priority-age-line-${escapeHtml(priority.className)}" points="${line}"></polyline>`;
  }).join("");
  const hoverPoints = coordinates.map((point, index) => {
    const previousX = index === 0 ? padding.left : (coordinates[index - 1].x + point.x) / 2;
    const nextX = index === coordinates.length - 1 ? width - padding.right : (point.x + coordinates[index + 1].x) / 2;
    const hitX = Math.max(padding.left, previousX);
    const hitWidth = Math.max(10, Math.min(width - padding.right, nextX) - hitX);
    const topY = Math.min(...priorities.map((priority) => point.yByPriority[priority.key]));
    const tooltipWidth = 196;
    const tooltipHeight = 34 + priorities.length * 15;
    const tooltipX = Math.min(width - padding.right - tooltipWidth, Math.max(padding.left, point.x - tooltipWidth / 2));
    const tooltipY = Math.max(padding.top + 4, topY - tooltipHeight - 14);

    return `
      <g class="chart-hover-point">
        <rect class="chart-hitbox" x="${round(hitX)}" y="${padding.top}" width="${round(hitWidth)}" height="${plotHeight}"></rect>
        ${priorities.map((priority) => (
          `<circle class="chart-marker chart-marker-${escapeHtml(priority.className)}" cx="${round(point.x)}" cy="${round(point.yByPriority[priority.key])}" r="4"></circle>`
        )).join("")}
        <g class="chart-tooltip" transform="translate(${round(tooltipX)} ${round(tooltipY)})">
          <rect width="${tooltipWidth}" height="${tooltipHeight}" rx="8"></rect>
          <text class="chart-tooltip-date" x="12" y="17">${escapeHtml(formatTooltipDate(point.date))}</text>
          ${priorities.map((priority, priorityIndex) => (
            `<text class="chart-tooltip-count" x="12" y="${34 + priorityIndex * 15}">${escapeHtml(priority.shortLabel)} 30d+: ${formatNumber(point[priority.key])}</text>`
          )).join("")}
        </g>
      </g>
    `;
  }).join("");

  return `
    <svg class="line-chart priority-age-trend-chart" viewBox="0 0 ${width} ${height}" role="img" aria-label="Open bugs aged 30 days or more by priority trend">
      ${grid}
      <line class="chart-axis" x1="${padding.left}" y1="${baselineY}" x2="${width - padding.right}" y2="${baselineY}"></line>
      ${releaseOverlay}
      ${lines}
      ${monthTicks}
      ${hoverPoints}
    </svg>
  `;
}

function renderBugRiskSeriesChart(points, dashboard = {}, series = [], ariaLabel = "Bug risk trend", options = {}) {
  const valueFormatter = options.valueFormatter || formatNumber;
  const axisFormatter = options.axisFormatter || formatNumber;
  const normalizedPoints = (points || [])
    .map((point) => ({
      date: point.date,
      ...Object.fromEntries(series.map((item) => [item.key, Number(point[item.key])])),
    }))
    .filter((point) => (
      /^\d{4}-\d{2}-\d{2}$/.test(String(point.date))
      && series.every((item) => Number.isFinite(point[item.key]))
    ));

  if (!normalizedPoints.length || !series.length) {
    return `<div class="empty-chart"></div>`;
  }

  const width = 920;
  const height = 380;
  const showReleaseOverlay = (
    dashboard.view === "trend"
    && state.dashboardOptions.releaseOverlay === "yes"
    && Array.isArray(dashboard.releaseMarkers)
    && dashboard.releaseMarkers.length > 0
  );
  const padding = {
    top: showReleaseOverlay ? 48 : 22,
    right: 26,
    bottom: 48,
    left: 58,
  };
  const plotWidth = width - padding.left - padding.right;
  const plotHeight = height - padding.top - padding.bottom;
  const rangeStart = parseDateOnly(dashboard.rangeStartDate || normalizedPoints[0].date);
  const rangeEnd = parseDateOnly(dashboard.rangeEndDate || normalizedPoints.at(-1).date);
  const startMs = rangeStart.getTime();
  const endMs = Math.max(startMs + dayMs(), rangeEnd.getTime());
  const maxValue = Math.max(...normalizedPoints.flatMap((point) => series.map((item) => point[item.key])), 1);
  const yStep = options.yStep || niceChartStep(maxValue / 6);
  const yMax = Math.max(yStep, Math.ceil(maxValue / yStep) * yStep);
  const yTicks = [];

  for (let value = 0; value <= yMax; value += yStep) {
    yTicks.push(value);
  }

  const coordinates = normalizedPoints.map((point) => {
    const dateMs = parseDateOnly(point.date).getTime();
    const ratio = Math.min(1, Math.max(0, (dateMs - startMs) / (endMs - startMs)));
    const x = padding.left + ratio * plotWidth;
    const yBySeries = Object.fromEntries(series.map((item) => {
      const value = point[item.key];
      return [item.key, padding.top + (1 - value / yMax) * plotHeight];
    }));
    return { ...point, x, yBySeries };
  });
  const baselineY = padding.top + plotHeight;
  const grid = yTicks.map((value) => {
    const y = padding.top + (1 - value / yMax) * plotHeight;
    return `
      <line class="chart-grid-line" x1="${padding.left}" y1="${round(y)}" x2="${width - padding.right}" y2="${round(y)}"></line>
      <text class="chart-axis-label" x="${padding.left - 12}" y="${round(y + 4)}" text-anchor="end">${escapeHtml(axisFormatter(value))}</text>
    `;
  }).join("");
  const monthTicks = buildMonthTicks(rangeStart, rangeEnd).map((tick) => {
    const ratio = Math.min(1, Math.max(0, (tick.getTime() - startMs) / (endMs - startMs)));
    const x = padding.left + ratio * plotWidth;
    return `<text class="chart-axis-label" x="${round(x)}" y="${height - 16}" text-anchor="middle">${formatMonth(tick)}</text>`;
  }).join("");
  const releaseOverlay = showReleaseOverlay
    ? renderReleaseOverlay(dashboard.releaseMarkers, {
      width,
      padding,
      plotWidth,
      baselineY,
      startMs,
      endMs,
    })
    : "";
  const lines = series.map((item) => {
    const line = coordinates.map((point) => `${round(point.x)},${round(point.yBySeries[item.key])}`).join(" ");
    return `<polyline class="chart-priority-line chart-priority-line-${escapeHtml(item.className)}" points="${line}"></polyline>`;
  }).join("");
  const hoverPoints = coordinates.map((point, index) => {
    const previousX = index === 0 ? padding.left : (coordinates[index - 1].x + point.x) / 2;
    const nextX = index === coordinates.length - 1 ? width - padding.right : (point.x + coordinates[index + 1].x) / 2;
    const hitX = Math.max(padding.left, previousX);
    const hitWidth = Math.max(10, Math.min(width - padding.right, nextX) - hitX);
    const topY = Math.min(...series.map((item) => point.yBySeries[item.key]));
    const tooltipWidth = 224;
    const tooltipHeight = 34 + series.length * 15;
    const tooltipX = Math.min(width - padding.right - tooltipWidth, Math.max(padding.left, point.x - tooltipWidth / 2));
    const tooltipY = Math.max(padding.top + 4, topY - tooltipHeight - 14);

    return `
      <g class="chart-hover-point">
        <rect class="chart-hitbox" x="${round(hitX)}" y="${padding.top}" width="${round(hitWidth)}" height="${plotHeight}"></rect>
        ${series.map((item) => (
          `<circle class="chart-marker chart-marker-${escapeHtml(item.className)}" cx="${round(point.x)}" cy="${round(point.yBySeries[item.key])}" r="4"></circle>`
        )).join("")}
        <g class="chart-tooltip" transform="translate(${round(tooltipX)} ${round(tooltipY)})">
          <rect width="${tooltipWidth}" height="${tooltipHeight}" rx="8"></rect>
          <text class="chart-tooltip-date" x="12" y="17">${escapeHtml(formatTooltipDate(point.date))}</text>
          ${series.map((item, itemIndex) => (
            `<text class="chart-tooltip-count" x="12" y="${34 + itemIndex * 15}">${escapeHtml(item.label)}: ${escapeHtml(valueFormatter(point[item.key]))}</text>`
          )).join("")}
        </g>
      </g>
    `;
  }).join("");

  return `
    <svg class="line-chart bug-risk-series-chart" viewBox="0 0 ${width} ${height}" role="img" aria-label="${escapeHtml(ariaLabel)}">
      ${grid}
      <line class="chart-axis" x1="${padding.left}" y1="${baselineY}" x2="${width - padding.right}" y2="${baselineY}"></line>
      ${releaseOverlay}
      ${lines}
      ${monthTicks}
      ${hoverPoints}
    </svg>
  `;
}

function renderLivePriorityChart(points, dashboard = {}) {
  const buckets = getDashboardPriorityBuckets(dashboard);
  const normalizedPoints = (points || [])
    .map((point) => ({
      date: point.date,
      ...Object.fromEntries(buckets.map((bucket) => [bucket.key, Number(point[bucket.key])])),
    }))
    .filter((point) => (
      /^\d{4}-\d{2}-\d{2}$/.test(String(point.date))
      && buckets.every((bucket) => Number.isFinite(point[bucket.key]))
    ));

  if (!normalizedPoints.length) {
    return `<div class="empty-chart"></div>`;
  }

  const width = 920;
  const height = 380;
  const showReleaseOverlay = (
    dashboard.view === "trend"
    && state.dashboardOptions.releaseOverlay === "yes"
    && Array.isArray(dashboard.releaseMarkers)
    && dashboard.releaseMarkers.length > 0
  );
  const padding = {
    top: showReleaseOverlay ? 48 : 22,
    right: 26,
    bottom: 48,
    left: 58,
  };
  const plotWidth = width - padding.left - padding.right;
  const plotHeight = height - padding.top - padding.bottom;
  const rangeStart = parseDateOnly(dashboard.rangeStartDate || normalizedPoints[0].date);
  const rangeEnd = parseDateOnly(dashboard.rangeEndDate || normalizedPoints.at(-1).date);
  const startMs = rangeStart.getTime();
  const endMs = Math.max(startMs + dayMs(), rangeEnd.getTime());
  const maxValue = Math.max(...normalizedPoints.map((point) => getPriorityTotal(point, buckets)), 1);
  const yStep = niceChartStep(maxValue / 6);
  const yMax = Math.max(yStep, Math.ceil(maxValue / yStep) * yStep);
  const yTicks = [];

  for (let value = 0; value <= yMax; value += yStep) {
    yTicks.push(value);
  }

  const coordinates = normalizedPoints.map((point) => {
    const dateMs = parseDateOnly(point.date).getTime();
    const ratio = Math.min(1, Math.max(0, (dateMs - startMs) / (endMs - startMs)));
    const x = padding.left + ratio * plotWidth;
    let cumulative = 0;
    const layers = {};

    for (const bucket of buckets) {
      const bottom = cumulative;
      cumulative += point[bucket.key];
      layers[bucket.key] = {
        bottom,
        top: cumulative,
        bottomY: padding.top + (1 - bottom / yMax) * plotHeight,
        topY: padding.top + (1 - cumulative / yMax) * plotHeight,
      };
    }

    return { ...point, x, total: cumulative, layers };
  });
  const baselineY = padding.top + plotHeight;
  const grid = yTicks.map((value) => {
    const y = padding.top + (1 - value / yMax) * plotHeight;
    return `
      <line class="chart-grid-line" x1="${padding.left}" y1="${round(y)}" x2="${width - padding.right}" y2="${round(y)}"></line>
      <text class="chart-axis-label" x="${padding.left - 12}" y="${round(y + 4)}" text-anchor="end">${formatNumber(value)}</text>
    `;
  }).join("");
  const monthTicks = buildMonthTicks(rangeStart, rangeEnd).map((tick) => {
    const ratio = Math.min(1, Math.max(0, (tick.getTime() - startMs) / (endMs - startMs)));
    const x = padding.left + ratio * plotWidth;
    return `<text class="chart-axis-label" x="${round(x)}" y="${height - 16}" text-anchor="middle">${formatMonth(tick)}</text>`;
  }).join("");
  const releaseOverlay = showReleaseOverlay
    ? renderReleaseOverlay(dashboard.releaseMarkers, {
      width,
      padding,
      plotWidth,
      baselineY,
      startMs,
      endMs,
    })
    : "";
  const areas = buckets.map((bucket) => {
    const upper = coordinates.map((point) => `${round(point.x)},${round(point.layers[bucket.key].topY)}`).join(" ");
    const lower = [...coordinates].reverse().map((point) => `${round(point.x)},${round(point.layers[bucket.key].bottomY)}`).join(" ");
    return `<polygon class="chart-priority-area chart-priority-area-${escapeHtml(bucket.className)}" points="${upper} ${lower}"></polygon>`;
  }).join("");
  const lines = buckets.map((bucket) => {
    const line = coordinates.map((point) => `${round(point.x)},${round(point.layers[bucket.key].topY)}`).join(" ");
    return `<polyline class="chart-priority-line chart-priority-line-${escapeHtml(bucket.className)}" points="${line}"></polyline>`;
  }).join("");
  const hoverPoints = coordinates.map((point, index) => {
    const previousX = index === 0 ? padding.left : (coordinates[index - 1].x + point.x) / 2;
    const nextX = index === coordinates.length - 1 ? width - padding.right : (point.x + coordinates[index + 1].x) / 2;
    const hitX = Math.max(padding.left, previousX);
    const hitWidth = Math.max(10, Math.min(width - padding.right, nextX) - hitX);
    const tooltipWidth = 196;
    const tooltipHeight = 49 + buckets.length * 15;
    const tooltipX = Math.min(width - padding.right - tooltipWidth, Math.max(padding.left, point.x - tooltipWidth / 2));
    const topLayerY = Math.min(...buckets.map((bucket) => point.layers[bucket.key].topY));
    const tooltipY = Math.max(padding.top + 4, topLayerY - tooltipHeight - 14);

    return `
      <g class="chart-hover-point">
        <rect class="chart-hitbox" x="${round(hitX)}" y="${padding.top}" width="${round(hitWidth)}" height="${plotHeight}"></rect>
        <circle class="chart-marker chart-marker-priority" cx="${round(point.x)}" cy="${round(point.layers.p0.topY)}" r="5"></circle>
        <g class="chart-tooltip" transform="translate(${round(tooltipX)} ${round(tooltipY)})">
          <rect width="${tooltipWidth}" height="${tooltipHeight}" rx="8"></rect>
          <text class="chart-tooltip-date" x="12" y="17">${escapeHtml(formatTooltipDate(point.date))}</text>
          ${buckets.map((bucket, bucketIndex) => (
            `<text class="chart-tooltip-count" x="12" y="${34 + bucketIndex * 15}">${escapeHtml(bucket.label)}: ${formatNumber(point[bucket.key])}</text>`
          )).join("")}
          <text class="chart-tooltip-count" x="12" y="${34 + buckets.length * 15}">Total: ${formatNumber(point.total)}</text>
        </g>
      </g>
    `;
  }).join("");

  return `
    <svg class="line-chart live-priority-chart" viewBox="0 0 ${width} ${height}" role="img" aria-label="Live bugs by priority trend">
      ${grid}
      <line class="chart-axis" x1="${padding.left}" y1="${baselineY}" x2="${width - padding.right}" y2="${baselineY}"></line>
      ${areas}
      ${releaseOverlay}
      ${lines}
      ${monthTicks}
      ${hoverPoints}
    </svg>
  `;
}

function renderReleaseOverlay(releaseMarkers, chart) {
  const markers = (releaseMarkers || [])
    .map((release) => {
      const dateMs = parseDateOnly(release.date).getTime();
      const ratio = Math.min(1, Math.max(0, (dateMs - chart.startMs) / (chart.endMs - chart.startMs)));
      const x = chart.padding.left + ratio * chart.plotWidth;
      const label = String(release.label || "").trim();
      return {
        date: release.date,
        label,
        x,
      };
    })
    .filter((release) => /^\d{4}-\d{2}-\d{2}$/.test(String(release.date)) && release.label)
    .sort((left, right) => left.date.localeCompare(right.date));

  if (!markers.length) {
    return "";
  }

  const labelRows = [14, 27, 40];
  const staggeredMarkers = staggerReleaseLabels(markers, labelRows.length);

  return staggeredMarkers.map((release) => {
    const labelX = Math.min(chart.width - chart.padding.right - 16, Math.max(chart.padding.left + 16, release.x));
    return `
      <g class="chart-release-marker">
        <line class="chart-release-line" x1="${round(release.x)}" y1="${chart.padding.top}" x2="${round(release.x)}" y2="${chart.baselineY}"></line>
        <text class="chart-release-label" x="${round(labelX)}" y="${labelRows[release.row]}" text-anchor="middle">${escapeHtml(release.label)}</text>
      </g>
    `;
  }).join("");
}

function staggerReleaseLabels(markers, rowCount) {
  const lastRightByRow = Array.from({ length: rowCount }, () => Number.NEGATIVE_INFINITY);

  return markers.map((marker) => {
    const labelWidth = Math.max(38, marker.label.length * 6.4 + 12);
    const left = marker.x - labelWidth / 2;
    const right = marker.x + labelWidth / 2;
    let row = lastRightByRow.findIndex((lastRight) => left > lastRight + 8);

    if (row === -1) {
      const earliestRight = Math.min(...lastRightByRow);
      row = lastRightByRow.indexOf(earliestRight);
    }

    lastRightByRow[row] = Math.max(lastRightByRow[row], right);
    return { ...marker, row };
  });
}

function renderLoading() {
  return `
    <section class="loading-block">
      <span></span>
      <span></span>
      <span></span>
    </section>
  `;
}

function renderLoadingCard() {
  return `<article class="health-card loading-card">${renderLoading()}</article>`;
}

function renderError(message) {
  return `
    <section class="error-panel">
      <i data-lucide="circle-alert"></i>
      <h1>Project Q needs attention</h1>
      <p>${escapeHtml(message)}</p>
      <button class="command-button" data-action="home">
        <i data-lucide="house"></i>
        <span>Home</span>
      </button>
    </section>
  `;
}

async function api(path) {
  const response = await fetch(path);
  const payload = await response.json();

  if (!response.ok) {
    throw new Error(payload.detail || payload.error || "Request failed.");
  }

  return payload;
}

function navigate(path) {
  window.location.hash = path;
}

function getSelectedGame() {
  return state.config?.games.find((game) => game.id === state.selectedGameId);
}

function updateSetting(setting, value) {
  state.settings = { ...state.settings, [setting]: value };
  localStorage.setItem(storageKey, JSON.stringify(state.settings));
  applyAppearance();
  setupRefreshTimer();
  render();
}

async function updateDashboardOption(option, value) {
  state.dashboardOptions = { ...state.dashboardOptions, [option]: value };

  if (state.route.name === "dashboard" && ["view", "window", "snapshotDate", "leakageRelease"].includes(option)) {
    await loadRouteData();
    return;
  }

  render();
}

function loadSettings() {
  try {
    return {
      appearance: "system",
      refreshRate: "manual",
      ...JSON.parse(localStorage.getItem(storageKey) || "{}"),
    };
  } catch {
    return { appearance: "system", refreshRate: "manual" };
  }
}

function loadDashboardEntry() {
  try {
    const entry = JSON.parse(sessionStorage.getItem(dashboardEntryStorageKey) || "null");
    if (!entry?.gameId || !entry?.kpiId || !entry?.cardName) {
      return null;
    }
    return {
      gameId: entry.gameId,
      kpiId: entry.kpiId,
      cardName: entry.cardName,
      mode: normalizeMode(entry.mode),
    };
  } catch {
    return null;
  }
}

function applyAppearance() {
  document.documentElement.dataset.theme = state.settings.appearance;
}

function refreshMinutes(value) {
  return {
    "15_minutes": 15,
    "30_minutes": 30,
    "60_minutes": 60,
  }[value] || null;
}

function dashboardWindowToMonths(value) {
  return {
    "1m": 1,
    "3m": 3,
    "6m": 6,
    "12m": 12,
    "3y": 36,
  }[value] || 6;
}

function todayForInput() {
  return new Date().toISOString().slice(0, 10);
}

function dayMs() {
  return 24 * 60 * 60 * 1000;
}

function parseDateOnly(value) {
  const [year, month, day] = String(value).split("-").map(Number);
  return new Date(year, month - 1, day);
}

function getDateKeysBetween(startDateKey, endDateKey) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(startDateKey)) || !/^\d{4}-\d{2}-\d{2}$/.test(String(endDateKey))) {
    return [];
  }

  const dates = [];
  const endDate = parseDateOnly(endDateKey);

  for (let cursor = parseDateOnly(startDateKey); cursor <= endDate; cursor = new Date(cursor.getTime() + dayMs())) {
    dates.push(formatDateKey(cursor));
  }

  return dates;
}

function formatDateKey(date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function niceChartStep(rawStep) {
  const safeStep = Math.max(1, rawStep);
  const magnitude = 10 ** Math.floor(Math.log10(safeStep));
  const normalized = safeStep / magnitude;
  let factor = 10;

  if (normalized <= 1) factor = 1;
  else if (normalized <= 2) factor = 2;
  else if (normalized <= 5) factor = 5;

  return Math.max(1, factor * magnitude);
}

function buildMonthTicks(startDate, endDate) {
  const ticks = [new Date(startDate)];
  const cursor = new Date(startDate.getFullYear(), startDate.getMonth() + 1, 1);

  while (cursor < endDate) {
    ticks.push(new Date(cursor));
    cursor.setMonth(cursor.getMonth() + 1);
  }

  if (!ticks.some((tick) => tick.getFullYear() === endDate.getFullYear() && tick.getMonth() === endDate.getMonth())) {
    ticks.push(new Date(endDate));
  }

  return ticks;
}

function formatMonth(value) {
  return new Intl.DateTimeFormat(undefined, {
    month: "short",
  }).format(value);
}

function formatTooltipDate(value) {
  return new Intl.DateTimeFormat(undefined, {
    month: "short",
    day: "numeric",
  }).format(parseDateOnly(value));
}

function round(value) {
  return Math.round(value * 10) / 10;
}

function ratingClass(rating) {
  return `rating-${String(rating || "").toLowerCase()}`;
}

function hydrateIcons() {
  if (window.lucide) {
    window.lucide.createIcons({
      attrs: {
        "stroke-width": 2,
      },
    });
  }
}

function formatNumber(value) {
  return new Intl.NumberFormat().format(value);
}

function formatPercent(value) {
  const number = Number(value);
  if (!Number.isFinite(number)) {
    return "No data";
  }

  return `${new Intl.NumberFormat(undefined, {
    maximumFractionDigits: number < 10 ? 1 : 0,
  }).format(round(number))}%`;
}

function formatPercentAxis(value) {
  return `${formatNumber(Math.round(Number(value) || 0))}%`;
}

function formatDays(value) {
  const number = Number(value);
  if (!Number.isFinite(number)) {
    return "No data";
  }

  return `${new Intl.NumberFormat(undefined, {
    maximumFractionDigits: number < 10 ? 1 : 0,
  }).format(round(number))}d`;
}

function formatDurationHours(value) {
  const number = Number(value);
  if (!Number.isFinite(number)) {
    return "No data";
  }

  if (number < 48) {
    return `${new Intl.NumberFormat(undefined, {
      maximumFractionDigits: number < 10 ? 1 : 0,
    }).format(round(number))} hours`;
  }

  const days = number / 24;
  return `${new Intl.NumberFormat(undefined, {
    maximumFractionDigits: days < 10 ? 1 : 0,
  }).format(round(days))} days`;
}

function formatNullableDays(value) {
  return Number.isFinite(Number(value)) ? formatDays(value) : "No data";
}

function formatDateTime(value) {
  return new Intl.DateTimeFormat(undefined, {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(value));
}

function formatDateOnly(value) {
  return new Intl.DateTimeFormat(undefined, {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  }).format(parseDateOnly(value));
}

function escapeHtml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}
