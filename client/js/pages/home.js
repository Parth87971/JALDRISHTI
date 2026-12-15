import { fetchCurrentUser, onAuthChange } from '../core/auth.js';
import { initNavbar } from '../ui/navbar.js';

initNavbar('home');

function renderHeroActions(user) {
  const container = document.getElementById('jd-hero-actions');
  if (!container) return;

  if (!user) {
    container.innerHTML = `
      <a href="/login.html" class="jd-btn jd-btn-primary">
        <i class="bi bi-box-arrow-in-right" aria-hidden="true"></i>
        <span>Citizen sign in</span>
      </a>
      <a href="/register.html" class="jd-btn jd-btn-outline">
        <i class="bi bi-person-plus" aria-hidden="true"></i>
        <span>Create an account</span>
      </a>
    `;
    return;
  }

  if (user.role === 'admin') {
    container.innerHTML = `
      <a href="/admin/index.html" class="jd-btn jd-btn-primary">
        <i class="bi bi-shield-check" aria-hidden="true"></i>
        <span>Open admin console</span>
      </a>
      <a href="/stats.html" class="jd-btn jd-btn-outline">
        <i class="bi bi-bar-chart-line" aria-hidden="true"></i>
        <span>View ward analytics</span>
      </a>
    `;
    return;
  }

  container.innerHTML = `
    <a href="/report.html" class="jd-btn jd-btn-primary">
      <i class="bi bi-plus-circle" aria-hidden="true"></i>
      <span>Report an issue</span>
    </a>
    <a href="/community.html" class="jd-btn jd-btn-outline">
      <i class="bi bi-geo-alt" aria-hidden="true"></i>
      <span>Community issues</span>
    </a>
  `;
}

onAuthChange(renderHeroActions);
fetchCurrentUser().then(renderHeroActions);

async function loadHeroSnapshot() {
  const container = document.getElementById('jd-hero-metrics');
  if (!container) return;

  try {
    const res = await fetch('/api/v1/analytics/summary');
    if (!res.ok) return;
    const payload = await res.json();
    const data = payload?.data || {};
    const total = Number(data.totalComplaints ?? data.totalIssues ?? 0);
    const resolved = Number(data.resolvedComplaints ?? data.resolvedCount ?? 0);
    const active = Math.max(0, total - resolved);
    const rate = total > 0 ? `${Math.round((resolved / total) * 100)}%` : '0%';

    const setMetric = (key, value) => {
      const el = container.querySelector(`[data-metric="${key}"]`);
      if (el) el.textContent = String(value);
    };

    setMetric('total', total);
    setMetric('resolved', resolved);
    setMetric('active', active);
    setMetric('resolutionRate', rate);
  } catch {
    // Keep placeholder dashes if offline
  }
}

loadHeroSnapshot();
