import { extractApiError } from '../core/api.js';
import { requireAuthGuard } from '../core/guard.js';
import * as adminService from '../services/admin.js';
import * as analyticsService from '../services/analytics.js';
import { renderSeverityChip, renderStatusBadge } from '../ui/badges.js';
import { initAdminShell } from '../ui/sidebar.js';
import { escapeHtml, qs } from '../utils/dom.js';
import { formatNumber } from '../utils/format.js';

let months = 6;
let latestWards = [];
const chartInstances = new Map();

function formatLabel(value) {
  return String(value || '')
    .replaceAll('_', ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

function formatMonthLabel(ym) {
  const match = /^(\d{4})-(\d{2})$/.exec(String(ym || ''));
  if (!match) return ym || '';
  const date = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, 1));
  return new Intl.DateTimeFormat('en-IN', {
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(date);
}

function formatDuration(milliseconds) {
  if (!Number.isFinite(milliseconds) || milliseconds < 0) return 'N/A';
  const totalHours = Math.round(milliseconds / (60 * 60 * 1000));
  const days = Math.floor(totalHours / 24);
  const hours = totalHours % 24;
  return days ? `${days}d ${hours}h` : `${hours}h`;
}

function formatOpenAge(createdAt) {
  const ms = Date.now() - new Date(createdAt).getTime();
  if (!Number.isFinite(ms) || ms < 0) return 'Just now';
  const hours = Math.floor(ms / (60 * 60 * 1000));
  if (hours < 24) return `${Math.max(1, hours)}h open`;
  const days = Math.floor(hours / 24);
  return `${days}d open`;
}

function destroyChart(key) {
  const existing = chartInstances.get(key);
  if (existing) {
    existing.destroy();
    chartInstances.delete(key);
  }
}

function getOrCreateCanvas(container, canvasId, label) {
  container.innerHTML = `<canvas id="${escapeHtml(canvasId)}" aria-label="${escapeHtml(label)}" role="img"></canvas>`;
  return container.querySelector('canvas');
}

function renderTrends(trends) {
  destroyChart('trends');
  const container = qs('#jd-chart-trends');
  const rawLabels = trends?.labels || [];
  const labels = rawLabels.map(formatMonthLabel);
  const reported = (trends?.series?.find((item) => item.name === 'Reported')?.data || []).map(
    (v) => Number(v) || 0
  );
  const resolved = (trends?.series?.find((item) => item.name === 'Resolved')?.data || []).map(
    (v) => Number(v) || 0
  );

  if (!labels.length || !window.Chart) {
    container.innerHTML = '<p class="jd-text-muted mb-0">No monthly trend data available.</p>';
    return;
  }

  const canvas = getOrCreateCanvas(container, 'jd-canvas-trends', 'Monthly complaint trends');
  const instance = new window.Chart(canvas, {
    type: 'bar',
    data: {
      labels,
      datasets: [
        {
          label: 'Reported',
          data: reported,
          backgroundColor: '#0d6e6e',
          borderRadius: 6,
          maxBarThickness: 26,
        },
        {
          label: 'Resolved',
          data: resolved,
          backgroundColor: '#10b981',
          borderRadius: 6,
          maxBarThickness: 26,
        },
      ],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      interaction: { mode: 'index', intersect: false },
      plugins: {
        legend: {
          position: 'top',
          align: 'end',
          labels: { usePointStyle: true, pointStyle: 'circle', font: { size: 12 } },
        },
        tooltip: {
          callbacks: {
            afterBody(items) {
              const idx = items?.[0]?.dataIndex;
              if (idx === undefined) return '';
              const rep = reported[idx] || 0;
              const res = resolved[idx] || 0;
              if (!rep) return 'Closure ratio: —';
              return `Closure ratio: ${Math.round((res / rep) * 100)}%`;
            },
          },
        },
      },
      scales: {
        y: { beginAtZero: true, ticks: { precision: 0 }, grid: { color: '#f1f5f9' } },
        x: { grid: { display: false } },
      },
    },
  });
  chartInstances.set('trends', instance);
}

function renderSeverityChart(container, chart) {
  destroyChart('severity');
  const rawLabels = chart?.labels || [];
  const labels = rawLabels.map(formatLabel);
  const values = (chart?.series?.[0]?.data || []).map((v) => Number(v) || 0);
  const total = values.reduce((sum, v) => sum + v, 0);

  if (!labels.length || !window.Chart) {
    container.innerHTML = '<p class="jd-text-muted mb-0">No severity data available.</p>';
    return;
  }

  const palette = { low: '#10b981', medium: '#f59e0b', high: '#dc2626' };
  const colors = rawLabels.map((l) => palette[l] || '#64748b');
  const canvas = getOrCreateCanvas(container, 'jd-canvas-severity', 'Issues by severity');
  const instance = new window.Chart(canvas, {
    type: 'doughnut',
    data: {
      labels,
      datasets: [
        {
          data: values,
          backgroundColor: colors,
          borderColor: '#ffffff',
          borderWidth: 2,
          hoverOffset: 4,
        },
      ],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      cutout: '66%',
      plugins: {
        legend: {
          position: 'bottom',
          labels: { usePointStyle: true, pointStyle: 'circle', padding: 14, font: { size: 12 } },
        },
        tooltip: {
          callbacks: {
            label(ctx) {
              const count = Number(ctx.raw) || 0;
              const pct = total ? Math.round((count / total) * 100) : 0;
              return ` ${ctx.label}: ${count} (${pct}%)`;
            },
          },
        },
      },
    },
  });
  chartInstances.set('severity', instance);
}

function renderWardChart(container, wards) {
  destroyChart('wards');
  if (!wards.length || !window.Chart) {
    container.innerHTML = '<p class="jd-text-muted mb-0">No ward workload data available.</p>';
    return;
  }

  const topWards = wards.slice(0, 8);
  const labels = topWards.map((w) => w.wardName || 'Unassigned');
  const canvas = getOrCreateCanvas(container, 'jd-canvas-wards', 'Ward complaint comparison');

  const instance = new window.Chart(canvas, {
    type: 'bar',
    data: {
      labels,
      datasets: [
        {
          label: 'Resolved',
          data: topWards.map((w) => Number(w.resolvedComplaints) || 0),
          backgroundColor: '#10b981',
          borderRadius: 4,
        },
        {
          label: 'In Progress',
          data: topWards.map((w) => Number(w.inProgressComplaints) || 0),
          backgroundColor: '#2563eb',
          borderRadius: 4,
        },
        {
          label: 'Pending',
          data: topWards.map((w) => Number(w.pendingComplaints) || 0),
          backgroundColor: '#f59e0b',
          borderRadius: 4,
        },
      ],
    },
    options: {
      indexAxis: 'y',
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: {
          position: 'top',
          align: 'end',
          labels: { usePointStyle: true, pointStyle: 'circle', font: { size: 12 } },
        },
      },
      scales: {
        x: { stacked: true, beginAtZero: true, ticks: { precision: 0 }, grid: { color: '#f1f5f9' } },
        y: { stacked: true, grid: { display: false } },
      },
    },
  });
  chartInstances.set('wards', instance);
}

function renderCategoryChart(container, chart) {
  destroyChart('category');
  const labels = (chart?.labels || []).map(formatLabel);
  const values = (chart?.series?.[0]?.data || []).map((v) => Number(v) || 0);
  const total = values.reduce((sum, v) => sum + v, 0);

  if (!labels.length || !window.Chart) {
    container.innerHTML = '<p class="jd-text-muted mb-0">No category data available.</p>';
    return;
  }

  const canvas = getOrCreateCanvas(container, 'jd-canvas-category', 'Issues by category');
  const instance = new window.Chart(canvas, {
    type: 'bar',
    data: {
      labels,
      datasets: [
        {
          label: 'Complaints',
          data: values,
          backgroundColor: ['#0d6e6e', '#dc2626', '#d97706', '#2563eb'],
          borderRadius: 6,
          barThickness: 22,
        },
      ],
    },
    options: {
      indexAxis: 'y',
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: { display: false },
        tooltip: {
          callbacks: {
            label(ctx) {
              const count = Number(ctx.raw) || 0;
              const pct = total ? Math.round((count / total) * 100) : 0;
              return ` ${count} reports (${pct}% share)`;
            },
          },
        },
      },
      scales: {
        x: { beginAtZero: true, ticks: { precision: 0 }, grid: { color: '#f1f5f9' } },
        y: { grid: { display: false } },
      },
    },
  });
  chartInstances.set('category', instance);
}

function renderPipelineBar(summary) {
  const rawTotal = Number(summary.totalComplaints) || 0;
  if (!rawTotal) {
    qs('#jd-pipeline-summary').textContent = 'No reports logged yet';
    qs('#jd-pipeline-bar').innerHTML = '';
    return;
  }

  const resolved = Number(summary.resolvedComplaints) || 0;
  const inProgress = Number(summary.inProgressComplaints) || 0;

  const pctResolved = Math.round((resolved / rawTotal) * 100);
  const pctProgress = Math.round((inProgress / rawTotal) * 100);
  const pctPending = Math.max(0, 100 - pctResolved - pctProgress);

  qs('#jd-pipeline-summary').textContent =
    `${pctResolved}% resolved · ${pctProgress}% in progress · ${pctPending}% pending`;
  qs('#jd-pipeline-bar').innerHTML = `
    <svg class="jd-pipeline-svg" viewBox="0 0 100 8" preserveAspectRatio="none" role="img" aria-label="Pipeline split">
      <rect x="0" y="0" width="${pctResolved}" height="8" fill="#10b981"></rect>
      <rect x="${pctResolved}" y="0" width="${pctProgress}" height="8" fill="#2563eb"></rect>
      <rect x="${pctResolved + pctProgress}" y="0" width="${pctPending}" height="8" fill="#94a3b8"></rect>
    </svg>
  `;
}

function renderUrgentQueue(issues = []) {
  const container = qs('#jd-urgent-queue');
  const severityRank = { high: 3, medium: 2, low: 1 };

  const openQueue = issues
    .filter((issue) => issue.status !== 'resolved')
    .sort((a, b) => {
      const sevDiff = (severityRank[b.severity] || 0) - (severityRank[a.severity] || 0);
      if (sevDiff !== 0) return sevDiff;
      return new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime();
    })
    .slice(0, 5);

  if (!openQueue.length) {
    container.innerHTML = `
      <div class="jd-empty-state">
        <div class="jd-empty-icon"><i class="bi bi-check2-all" aria-hidden="true"></i></div>
        <h3 class="h6 mb-1">Zero unresolved backlog</h3>
        <p class="small jd-text-muted mb-0">All logged water issues have been resolved.</p>
      </div>
    `;
    return;
  }

  container.innerHTML = openQueue
    .map(
      (issue) => `
        <div class="jd-urgent-row">
          <div class="min-w-0">
            <div class="d-flex flex-wrap align-items-center gap-2 mb-1">
              <span class="jd-mono jd-text-xs jd-text-muted">${escapeHtml(issue.ticketId || '—')}</span>
              ${renderSeverityChip(issue.severity)}
              ${renderStatusBadge(issue.status)}
              ${
                issue.images?.length
                  ? `<span class="jd-badge jd-badge-neutral"><i class="bi bi-camera" aria-hidden="true"></i>${issue.images.length}</span>`
                  : ''
              }
            </div>
            <div class="fw-semibold text-truncate">${escapeHtml(issue.title || 'Water complaint')}</div>
            <div class="jd-text-xs jd-text-muted">
              ${escapeHtml(issue.wardName || 'Unassigned')} · ${escapeHtml(formatLabel(issue.category))} · ${escapeHtml(formatOpenAge(issue.createdAt))}
            </div>
          </div>
          <a href="/admin/issue.html?id=${encodeURIComponent(issue.id)}" class="jd-btn jd-btn-outline jd-btn-sm flex-shrink-0">
            Review
          </a>
        </div>
      `
    )
    .join('');
}

function renderInsights(summary, breakdown, wards, issues = []) {
  const catLabels = breakdown?.category?.labels || [];
  const catValues = breakdown?.category?.series?.[0]?.data || [];
  let topCatIdx = -1;
  let topCatVal = -1;
  catValues.forEach((v, i) => {
    const n = Number(v) || 0;
    if (n > topCatVal) {
      topCatVal = n;
      topCatIdx = i;
    }
  });

  const total = Math.max(1, Number(summary?.totalComplaints) || 0);
  if (topCatIdx >= 0 && topCatVal > 0) {
    qs('#jd-insight-top-category').textContent = formatLabel(catLabels[topCatIdx]);
    qs('#jd-insight-top-category-meta').textContent =
      `${formatNumber(topCatVal)} reports (${Math.round((topCatVal / total) * 100)}% of citywide intake)`;
  }

  const sortedByBacklog = [...wards].sort(
    (a, b) =>
      (b.pendingComplaints || 0) +
      (b.inProgressComplaints || 0) -
      ((a.pendingComplaints || 0) + (a.inProgressComplaints || 0)) ||
      (b.totalComplaints || 0) - (a.totalComplaints || 0)
  );
  if (sortedByBacklog.length) {
    const w = sortedByBacklog[0];
    const open = (w.pendingComplaints || 0) + (w.inProgressComplaints || 0);
    qs('#jd-insight-top-ward').textContent = w.wardName || 'Unassigned';
    qs('#jd-insight-top-ward-meta').textContent =
      `${formatNumber(open)} active open · ${formatNumber(w.totalComplaints)} total logged`;
  }

  const eligibleWards = wards.filter((w) => (w.totalComplaints || 0) > 0);
  const sortedByRate = [...eligibleWards].sort(
    (a, b) =>
      (b.resolutionRate || 0) - (a.resolutionRate || 0) ||
      (b.resolvedComplaints || 0) - (a.resolvedComplaints || 0)
  );
  if (sortedByRate.length) {
    const best = sortedByRate[0];
    qs('#jd-insight-best-ward').textContent = best.wardName || 'Unassigned';
    qs('#jd-insight-best-ward-meta').textContent =
      `${Number(best.resolutionRate || 0).toFixed(1)}% resolved (${formatNumber(best.resolvedComplaints)} of ${formatNumber(best.totalComplaints)})`;
  }

  const sampled = issues.length;
  const withPhotos = issues.filter((issue) => (issue.images?.length || 0) > 0).length;
  const totalUpvotes = issues.reduce((acc, issue) => acc + (Number(issue.upvoteCount) || 0), 0);
  const photoPct = sampled ? Math.round((withPhotos / sampled) * 100) : 0;

  qs('#jd-insight-evidence').textContent = sampled
    ? `${photoPct}% photo-verified`
    : 'No recent sample';
  qs('#jd-insight-evidence-meta').textContent = sampled
    ? `${formatNumber(withPhotos)} of ${formatNumber(sampled)} sampled tickets include photos · ${formatNumber(totalUpvotes)} citizen upvotes`
    : 'Citizen photos and community upvotes appear here as complaints arrive.';
}

function renderWards(wards, totalCitywide) {
  const container = qs('#jd-analytics-wards');
  if (!wards.length) {
    container.innerHTML =
      '<p class="jd-empty-state jd-text-muted mb-0">No ward complaint data available.</p>';
    return;
  }

  const denominator = Math.max(1, Number(totalCitywide) || 0);

  container.innerHTML = `
    <div class="table-responsive">
      <table class="jd-table">
        <caption class="visually-hidden">Complaint totals, city share, and resolution rates by ward</caption>
        <thead>
          <tr>
            <th scope="col">Ward</th>
            <th scope="col">Total</th>
            <th scope="col">Pending</th>
            <th scope="col">In progress</th>
            <th scope="col">Resolved</th>
            <th scope="col">Open backlog</th>
            <th scope="col">City share</th>
            <th scope="col">Resolution rate</th>
          </tr>
        </thead>
        <tbody>
          ${wards
            .map((ward) => {
              const rate = Number(ward.resolutionRate || 0);
              const openBacklog =
                (Number(ward.pendingComplaints) || 0) + (Number(ward.inProgressComplaints) || 0);
              const sharePct = Math.round(((Number(ward.totalComplaints) || 0) / denominator) * 100);
              const badgeClass =
                rate >= 60
                  ? 'jd-badge-status-resolved'
                  : rate >= 25
                    ? 'jd-badge-status-in_progress'
                    : 'jd-badge-neutral';
              const barTone =
                rate >= 60
                  ? 'jd-ward-progress-success'
                  : rate >= 25
                    ? 'jd-ward-progress-primary'
                    : 'jd-ward-progress-warning';

              return `
                <tr>
                  <th scope="row">${escapeHtml(ward.wardName || 'Unassigned')}</th>
                  <td class="jd-tabular fw-semibold">${formatNumber(ward.totalComplaints)}</td>
                  <td class="jd-tabular">${formatNumber(ward.pendingComplaints)}</td>
                  <td class="jd-tabular">${formatNumber(ward.inProgressComplaints)}</td>
                  <td class="jd-tabular">${formatNumber(ward.resolvedComplaints)}</td>
                  <td class="jd-tabular">${formatNumber(openBacklog)}</td>
                  <td class="jd-tabular jd-text-muted">${sharePct}%</td>
                  <td>
                    <div class="d-flex align-items-center gap-2">
                      <progress class="jd-ward-progress ${barTone} flex-grow-1" max="100" value="${rate.toFixed(1)}" aria-label="${escapeHtml(ward.wardName || 'Ward')} resolution rate ${rate.toFixed(1)}%"></progress>
                      <span class="jd-badge ${badgeClass} jd-tabular">${rate.toFixed(1)}%</span>
                    </div>
                  </td>
                </tr>
              `;
            })
            .join('')}
        </tbody>
      </table>
    </div>
  `;
}

function exportWardsCsv() {
  if (!latestWards.length) return;
  const headers = [
    'Ward',
    'Total Complaints',
    'Pending',
    'In Progress',
    'Resolved',
    'Open Backlog',
    'Resolution Rate (%)',
  ];
  const rows = latestWards.map((w) => {
    const open = (Number(w.pendingComplaints) || 0) + (Number(w.inProgressComplaints) || 0);
    return [
      `"${String(w.wardName || 'Unassigned').replace(/"/g, '""')}"`,
      w.totalComplaints || 0,
      w.pendingComplaints || 0,
      w.inProgressComplaints || 0,
      w.resolvedComplaints || 0,
      open,
      Number(w.resolutionRate || 0).toFixed(1),
    ].join(',');
  });

  const csv = [headers.join(','), ...rows].join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `jaldrishti-ward-analytics-${new Date().toISOString().slice(0, 10)}.csv`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

async function loadAnalytics() {
  const loading = qs('#jd-analytics-loading');
  const content = qs('#jd-analytics-content');
  const errorRegion = qs('#jd-analytics-error');
  const exportBtn = qs('#jd-export-csv-btn');

  errorRegion.classList.add('d-none');
  content.classList.add('d-none');
  loading.classList.remove('d-none');

  try {
    const [summary, breakdown, wards, trends, overview, issueSample] = await Promise.all([
      analyticsService.getSummary(),
      analyticsService.getBreakdown(),
      analyticsService.getWards(),
      analyticsService.getTrends(months),
      adminService.getDashboardOverview().catch(() => null),
      adminService.listIssues({ limit: 50 }).catch(() => ({ issues: [] })),
    ]);

    latestWards = wards;
    exportBtn.disabled = !wards.length;

    const issues = issueSample?.issues || [];
    const total = Number(summary.totalComplaints) || 0;
    const pending = Number(summary.pendingComplaints) || 0;
    const inProgress = Number(summary.inProgressComplaints) || 0;
    const resolved = Number(summary.resolvedComplaints) || 0;
    const backlog = pending + inProgress;
    const highOpenCount = issues.filter(
      (item) => item.status !== 'resolved' && item.severity === 'high'
    ).length;
    const withPhotos = issues.filter((item) => (item.images?.length || 0) > 0).length;
    const photoPct = issues.length ? Math.round((withPhotos / issues.length) * 100) : 0;
    const agingCount = overview?.agingComplaintsOver7Days ?? 0;

    qs('#jd-analytics-total').textContent = formatNumber(total);
    qs('#jd-analytics-total-meta').textContent = overview
      ? `+${formatNumber(overview.complaintsReceivedThisMonth)} this month · ${photoPct}% with photos`
      : `${photoPct}% backed by photo evidence`;

    qs('#jd-analytics-backlog').textContent = formatNumber(backlog);
    qs('#jd-analytics-backlog-meta').textContent =
      `${formatNumber(pending)} pending · ${formatNumber(inProgress)} in progress`;

    qs('#jd-analytics-rate').textContent = `${Number(summary.resolutionRate || 0).toFixed(1)}%`;
    qs('#jd-analytics-rate-meta').textContent = overview
      ? `${formatNumber(resolved)} of ${formatNumber(total)} resolved · ${formatNumber(overview.totalRegisteredCitizens)} citizens`
      : `${formatNumber(resolved)} of ${formatNumber(total)} complaints resolved`;

    qs('#jd-analytics-time').textContent = formatDuration(summary.averageResolutionTimeMs);
    qs('#jd-analytics-time-meta').textContent =
      `SLA target ≤ 48h · ${formatNumber(highOpenCount)} urgent open`;

    qs('#jd-sla-high-open').textContent = formatNumber(highOpenCount);
    qs('#jd-sla-aging').textContent = formatNumber(agingCount);

    loading.classList.add('d-none');
    content.classList.remove('d-none');

    renderTrends(trends);
    renderSeverityChart(qs('#jd-chart-severity'), breakdown.severity);
    renderWardChart(qs('#jd-chart-wards'), wards);
    renderCategoryChart(qs('#jd-chart-category'), breakdown.category);
    renderPipelineBar(summary);
    renderUrgentQueue(issues);
    renderInsights(summary, breakdown, wards, issues);
    renderWards(wards, total);
  } catch (error) {
    const parsed = extractApiError(error);
    loading.classList.add('d-none');
    qs('#jd-analytics-error-message').textContent =
      `Analytics could not be loaded. ${parsed.message}`;
    errorRegion.classList.remove('d-none');
  }
}

async function initAnalyticsPage() {
  const user = await requireAuthGuard({ roles: ['admin'] });
  if (!user) return;
  initAdminShell({ activeKey: 'analytics', pageTitle: 'Water Service Analytics', user });

  qs('#jd-analytics-retry').addEventListener('click', loadAnalytics);
  qs('#jd-export-csv-btn').addEventListener('click', exportWardsCsv);
  qs('#jd-trends-months').addEventListener('change', (event) => {
    months = Number(event.target.value);
    loadAnalytics();
  });
  qs('#jd-trends-form').addEventListener('submit', (event) => {
    event.preventDefault();
    months = Number(qs('#jd-trends-months').value);
    loadAnalytics();
  });

  await loadAnalytics();
}

initAnalyticsPage();
