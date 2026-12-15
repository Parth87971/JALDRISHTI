import { extractApiError } from '../core/api.js';
import { requireAuthGuard } from '../core/guard.js';
import { listPublicIssues } from '../services/issues.js';
import { listWards } from '../services/locations.js';
import { renderSeverityChip, renderStatusBadge } from '../ui/badges.js';
import { initNavbar } from '../ui/navbar.js';
import { escapeHtml, qs } from '../utils/dom.js';
import { formatDateTime, formatNumber } from '../utils/format.js';

let map = null;
let markerLayer = null;
const markerById = new Map();
const state = { page: 1, totalPages: 1, filters: {} };

const STATUS_MARKER_STYLE = {
  pending: { color: '#b45309', fillColor: '#f59e0b' },
  in_progress: { color: '#1d4ed8', fillColor: '#3b82f6' },
  resolved: { color: '#047857', fillColor: '#10b981' },
};

function toLabel(value) {
  return value ? String(value).replaceAll('_', ' ').replace(/\b\w/g, (c) => c.toUpperCase()) : '—';
}

function getCoordinates(issue) {
  const coords = issue?.location?.coordinates;
  if (Array.isArray(coords) && coords.length === 2) {
    const [lng, lat] = coords.map(Number);
    if (Number.isFinite(lat) && Number.isFinite(lng)) return [lat, lng];
  }
  return null;
}

function initMap() {
  const mapEl = qs('#jd-community-map');
  if (!mapEl || !window.L) return;
  map = window.L.map(mapEl, { scrollWheelZoom: false }).setView([18.5204, 73.8567], 12);

  const primaryTiles = window.L.tileLayer(
    'https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}',
    {
      maxZoom: 19,
      attribution: 'Tiles &copy; Esri &mdash; Source: Esri, HERE, Garmin, OpenStreetMap contributors',
    }
  );
  let switched = false;
  primaryTiles.on('tileerror', () => {
    if (switched) return;
    switched = true;
    map.removeLayer(primaryTiles);
    window.L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '&copy; OpenStreetMap contributors',
    }).addTo(map);
  });
  primaryTiles.addTo(map);
  markerLayer = window.L.layerGroup().addTo(map);

  window.setTimeout(() => map?.invalidateSize(), 360);
  window.addEventListener('resize', () => map?.invalidateSize());
}

function renderMarkers(issues) {
  if (!map || !markerLayer) return;
  markerLayer.clearLayers();
  markerById.clear();

  const coordsList = [];
  for (const issue of issues) {
    const pos = getCoordinates(issue);
    if (!pos) continue;
    coordsList.push(pos);

    const style = STATUS_MARKER_STYLE[issue.status] || { color: '#0d6e6e', fillColor: '#0d6e6e' };
    const popup = `
      <strong>${escapeHtml(issue.title || 'Water issue')}</strong><br />
      <span>${escapeHtml(issue.ticketId || '')} · ${escapeHtml(toLabel(issue.status))}</span><br />
      <span>${escapeHtml(issue.wardName || 'Unassigned')}${issue.address ? ` · ${escapeHtml(issue.address)}` : ''}</span>
    `;
    const marker = window.L.circleMarker(pos, {
      radius: 8,
      color: style.color,
      fillColor: style.fillColor,
      fillOpacity: 0.9,
      weight: 2,
    })
      .bindPopup(popup)
      .addTo(markerLayer);

    const id = String(issue.id || issue._id || '');
    if (id) markerById.set(id, marker);
  }

  if (coordsList.length > 1) {
    map.fitBounds(coordsList, { padding: [28, 28], maxZoom: 14 });
  } else if (coordsList.length === 1) {
    map.setView(coordsList[0], 14);
  } else {
    map.setView([18.5204, 73.8567], 12);
  }
  window.setTimeout(() => map?.invalidateSize(), 250);
}

function renderList(issues) {
  const container = qs('#jd-community-list');
  if (!issues.length) {
    container.innerHTML = `
      <div class="jd-empty-state">
        <div class="jd-empty-icon"><i class="bi bi-droplet" aria-hidden="true"></i></div>
        <h3 class="h6 mb-1">No matching community issues</h3>
        <p class="small jd-text-muted mb-3">Try clearing filters or report a new water issue in your ward.</p>
        <a href="/report.html" class="jd-btn jd-btn-primary jd-btn-sm">Report an Issue</a>
      </div>
    `;
    return;
  }

  container.innerHTML = issues
    .map((issue) => {
      const id = String(issue.id || issue._id || '');
      const hasCoords = Boolean(getCoordinates(issue));
      return `
        <article class="jd-record-row align-items-start flex-column gap-2">
          <div class="d-flex flex-wrap align-items-center justify-content-between gap-2 w-100">
            <div class="d-flex flex-wrap align-items-center gap-2">
              ${renderStatusBadge(issue.status || 'pending')}
              ${renderSeverityChip(issue.severity || 'low')}
              <span class="jd-badge jd-badge-neutral">${escapeHtml(toLabel(issue.category))}</span>
            </div>
            <span class="jd-mono jd-text-xs jd-text-muted">${escapeHtml(issue.ticketId || '')}</span>
          </div>
          <div class="w-100">
            <h3 class="h6 mb-1">${escapeHtml(issue.title || 'Water service complaint')}</h3>
            <p class="small jd-text-muted mb-2">${escapeHtml((issue.description || '').slice(0, 140))}${(issue.description || '').length > 140 ? '…' : ''}</p>
            <div class="d-flex flex-wrap align-items-center justify-content-between gap-2">
              <div class="jd-text-xs jd-text-muted">
                <i class="bi bi-geo-alt me-1" aria-hidden="true"></i>
                ${escapeHtml(issue.wardName || 'Unassigned')}${issue.address ? ` · ${escapeHtml(issue.address)}` : ''} · ${escapeHtml(formatDateTime(issue.createdAt))}
              </div>
              ${
                hasCoords
                  ? `<button type="button" class="jd-btn jd-btn-outline jd-btn-sm" data-focus-issue="${escapeHtml(id)}">
                      <i class="bi bi-crosshair" aria-hidden="true"></i>
                      <span>Locate on map</span>
                    </button>`
                  : ''
              }
            </div>
          </div>
        </article>
      `;
    })
    .join('');
}

async function loadIssues() {
  qs('#jd-community-error').classList.add('d-none');
  try {
    const { issues, meta } = await listPublicIssues({
      ...state.filters,
      page: state.page,
      limit: 12,
    });
    const total = Number(meta?.total ?? issues.length);
    const openOnPage = issues.filter((i) => i.status !== 'resolved').length;
    const resolvedOnPage = issues.filter((i) => i.status === 'resolved').length;
    if (qs('#jd-comm-stat-total')) qs('#jd-comm-stat-total').textContent = formatNumber(issues.length);
    if (qs('#jd-comm-stat-open')) qs('#jd-comm-stat-open').textContent = formatNumber(openOnPage);
    if (qs('#jd-comm-stat-resolved')) {
      qs('#jd-comm-stat-resolved').textContent = formatNumber(resolvedOnPage);
    }

    state.totalPages = meta?.pages || meta?.totalPages || 1;
    qs('#jd-community-count').textContent = `${formatNumber(total)} report${total === 1 ? '' : 's'}`;
    qs('#jd-community-pagination').classList.toggle('d-none', total === 0);
    qs('#jd-community-page-info').textContent = `Page ${state.page} of ${state.totalPages}`;
    qs('#comm-prev').disabled = state.page <= 1;
    qs('#comm-next').disabled = state.page >= state.totalPages;

    renderList(issues);
    renderMarkers(issues);
  } catch (error) {
    const errEl = qs('#jd-community-error');
    errEl.textContent = `Could not load community issues. ${extractApiError(error).message}`;
    errEl.classList.remove('d-none');
  }
}

async function initPage() {
  initNavbar('community');
  const user = await requireAuthGuard({ roles: ['citizen', 'admin'] });
  if (!user) return;

  initMap();

  try {
    const wards = await listWards();
    qs('#comm-ward').insertAdjacentHTML(
      'beforeend',
      wards
        .map(
          (w) =>
            `<option value="${escapeHtml(w.id || w._id)}">${escapeHtml(w.code ? `${w.code} — ${w.name}` : w.name)}</option>`
        )
        .join('')
    );
  } catch {
    // Ward filter optional
  }

  const submitFilters = () => {
    const form = qs('#jd-community-filter-form');
    state.filters = {
      q: form.q.value.trim() || undefined,
      ward: form.ward.value || undefined,
      category: form.category.value || undefined,
      status: form.status.value || undefined,
    };
    state.page = 1;
    loadIssues();
  };

  qs('#jd-community-filter-form').addEventListener('submit', (e) => {
    e.preventDefault();
    submitFilters();
  });

  ['#comm-ward', '#comm-category', '#comm-status'].forEach((selector) => {
    qs(selector)?.addEventListener('change', submitFilters);
  });

  qs('#comm-reset').addEventListener('click', () => {
    window.setTimeout(() => {
      state.filters = {};
      state.page = 1;
      loadIssues();
    });
  });

  qs('#comm-prev').addEventListener('click', () => {
    if (state.page > 1) {
      state.page -= 1;
      loadIssues();
    }
  });
  qs('#comm-next').addEventListener('click', () => {
    if (state.page < state.totalPages) {
      state.page += 1;
      loadIssues();
    }
  });

  qs('#jd-community-list').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-focus-issue]');
    if (!btn || !map) return;
    const marker = markerById.get(btn.dataset.focusIssue);
    if (marker) {
      map.setView(marker.getLatLng(), 15, { animate: true });
      marker.openPopup();
    }
  });

  await loadIssues();
}

initPage();
