import { extractApiError } from '../core/api.js';
import { requireAuthGuard } from '../core/guard.js';
import * as analyticsService from '../services/analytics.js';
import { initAdminShell } from '../ui/sidebar.js';
import { escapeHtml, qs } from '../utils/dom.js';
import { formatNumber } from '../utils/format.js';

let months = 6;
const chartInstances = new Map();

function formatLabel(value) {
  return String(value || '')
    .replaceAll('_', ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

function formatDuration(milliseconds) {
  if (!Number.isFinite(milliseconds) || milliseconds < 0) return 'N/A';
  const totalHours = Math.round(milliseconds / (60 * 60 * 1000));
  const days = Math.floor(totalHours / 24);
  const hours = totalHours % 24;
  return days ? `${days}d ${hours}h` : `${hours}h`;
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

function renderCategoryChart(container, chart) {
  destroyChart('category');
  const labels = (chart?.labels || []).map(formatLabel);
  const values = (chart?.series?.[0]?.data || []).map((v) => Number(v) || 0);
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
          label: 'Reports',
          data: values,
          backgroundColor: ['#087e83', '#dc2626', '#d97706', '#2563eb'],
          borderRadius: 6,
          barThickness: 22,
        },
      ],
    },
    options: {
      indexAxis: 'y',
      responsive: true,
      maintainAspectRatio: false,
      plugins: { legend: { display: false } },
      scales: {
        x: { beginAtZero: true, ticks: { precision: 0 }, grid: { color: '#f1f5f9' } },
        y: { grid: { display: false } },
      },
    },
  });
  chartInstances.set('category', instance);
}

function renderDoughnutChart(key, container, chart, paletteMap) {
  destroyChart(key);
  const rawLabels = chart?.labels || [];
  const labels = rawLabels.map(formatLabel);
  const values = (chart?.series?.[0]?.data || []).map((v) => Number(v) || 0);
  if (!labels.length || !window.Chart) {
    container.innerHTML = '<p class="jd-text-muted mb-0">No breakdown data available.</p>';
    return;
  }

  const colors = rawLabels.map((l) => paletteMap[l] || '#087e83');
  const canvas = getOrCreateCanvas(container, `jd-canvas-${key}`, `Issues by ${key}`);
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
      cutout: '64%',
      plugins: {
        legend: {
          position: 'bottom',
          labels: { usePointStyle: true, pointStyle: 'circle', padding: 14, font: { size: 12 } },
        },
      },
    },
  });
  chartInstances.set(key, instance);
}

function renderTrends(trends) {
  destroyChart('trends');
  const container = qs('#jd-chart-trends');
  const labels = trends?.labels || [];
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
          backgroundColor: '#087e83',
          borderRadius: 6,
          maxBarThickness: 28,
        },
        {
          label: 'Resolved',
          data: resolved,
          backgroundColor: '#10b981',
          borderRadius: 6,
          maxBarThickness: 28,
        },
      ],
    },
    options: {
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
        y: { beginAtZero: true, ticks: { precision: 0 }, grid: { color: '#f1f5f9' } },
        x: { grid: { display: false } },
      },
    },
  });
  chartInstances.set('trends', instance);
}

function renderInsights(summary, breakdown, wards) {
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
      `${formatNumber(topCatVal)} reports (${Math.round((topCatVal / total) * 100)}% of total)`;
  }

  const sortedByVolume = [...wards].sort(
    (a, b) => (b.totalComplaints || 0) - (a.totalComplaints || 0)
  );
  if (sortedByVolume.length) {
    const topWard = sortedByVolume[0];
    qs('#jd-insight-top-ward').textContent = topWard.wardName || 'Unassigned';
    qs('#jd-insight-top-ward-meta').textContent =
      `${formatNumber(topWard.totalComplaints)} total · ${formatNumber((topWard.pendingComplaints || 0) + (topWard.inProgressComplaints || 0))} open`;
  }

  const pending = Number(summary?.pendingComplaints) || 0;
  const inProgress = Number(summary?.inProgressComplaints) || 0;
  const openCount = pending + inProgress;
  qs('#jd-insight-backlog').textContent = `${formatNumber(openCount)} open complaints`;
  qs('#jd-insight-backlog-meta').textContent =
    `${formatNumber(pending)} awaiting triage · ${formatNumber(inProgress)} in progress`;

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
}

function renderWards(wards) {
  const container = qs('#jd-analytics-wards');
  if (!wards.length) {
    container.innerHTML =
      '<p class="jd-empty-state jd-text-muted mb-0">No ward complaint data available.</p>';
    return;
  }
  container.innerHTML = `
    <div class="table-responsive">
      <table class="jd-table">
        <caption class="visually-hidden">Complaint totals and resolution rates by ward</caption>
        <thead><tr><th scope="col">Ward</th><th scope="col">Total</th><th scope="col">Pending</th><th scope="col">In progress</th><th scope="col">Resolved</th><th scope="col">Open backlog</th><th scope="col">Resolution rate</th></tr></thead>
        <tbody>
          ${wards
            .map((ward) => {
              const rate = Number(ward.resolutionRate || 0);
              const openBacklog =
                (Number(ward.pendingComplaints) || 0) + (Number(ward.inProgressComplaints) || 0);
              const badgeClass =
                rate >= 50
                  ? 'jd-badge-status-resolved'
                  : rate > 0
                    ? 'jd-badge-status-in_progress'
                    : 'jd-badge-neutral';
              return `
                <tr>
                  <th scope="row">${escapeHtml(ward.wardName || 'Unassigned')}</th>
                  <td class="jd-tabular fw-semibold">${formatNumber(ward.totalComplaints)}</td>
                  <td class="jd-tabular">${formatNumber(ward.pendingComplaints)}</td>
                  <td class="jd-tabular">${formatNumber(ward.inProgressComplaints)}</td>
                  <td class="jd-tabular">${formatNumber(ward.resolvedComplaints)}</td>
                  <td class="jd-tabular">${formatNumber(openBacklog)}</td>
                  <td><span class="jd-badge ${badgeClass} jd-tabular">${rate.toFixed(1)}%</span></td>
                </tr>
              `;
            })
            .join('')}
        </tbody>
      </table>
    </div>
  `;
}

async function loadAnalytics() {
  const loading = qs('#jd-analytics-loading');
  const content = qs('#jd-analytics-content');
  const errorRegion = qs('#jd-analytics-error');
  errorRegion.classList.add('d-none');
  content.classList.add('d-none');
  loading.classList.remove('d-none');
  try {
    const [summary, breakdown, wards, trends] = await Promise.all([
      analyticsService.getSummary(),
      analyticsService.getBreakdown(),
      analyticsService.getWards(),
      analyticsService.getTrends(months),
    ]);
    qs('#jd-analytics-total').textContent = formatNumber(summary.totalComplaints);
    qs('#jd-analytics-pending').textContent = formatNumber(summary.pendingComplaints);
    qs('#jd-analytics-progress').textContent = formatNumber(summary.inProgressComplaints);
    qs('#jd-analytics-resolved').textContent = formatNumber(summary.resolvedComplaints);
    qs('#jd-analytics-rate').textContent = `${Number(summary.resolutionRate || 0).toFixed(1)}%`;
    qs('#jd-analytics-time').textContent = formatDuration(summary.averageResolutionTimeMs);
    loading.classList.add('d-none');
    content.classList.remove('d-none');
    renderCategoryChart(qs('#jd-chart-category'), breakdown.category);
    renderDoughnutChart('severity', qs('#jd-chart-severity'), breakdown.severity, {
      low: '#10b981',
      medium: '#f59e0b',
      high: '#ef4444',
    });
    renderDoughnutChart('status', qs('#jd-chart-status'), breakdown.status, {
      pending: '#64748b',
      in_progress: '#2563eb',
      resolved: '#10b981',
    });
    renderTrends(trends);
    renderInsights(summary, breakdown, wards);
    renderWards(wards);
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
  qs('#jd-trends-form').addEventListener('submit', (event) => {
    event.preventDefault();
    months = Number(qs('#jd-trends-months').value);
    loadAnalytics();
  });
  await loadAnalytics();
}

initAnalyticsPage();
