import { extractApiError } from '../core/api.js';
import { requireAuthGuard } from '../core/guard.js';
import * as adminService from '../services/admin.js';
import { listWards } from '../services/locations.js';
import { renderStatusBadge } from '../ui/badges.js';
import { initAdminShell } from '../ui/sidebar.js';
import { escapeHtml, qs } from '../utils/dom.js';
import { formatDateTime, formatNumber } from '../utils/format.js';

let map;
let markerLayer;
let lastSearch = () => loadMapIssues({});

const STATUS_MARKER_STYLE = {
  pending: { color: '#b45309', fillColor: '#f59e0b' },
  in_progress: { color: '#1d4ed8', fillColor: '#3b82f6' },
  resolved: { color: '#047857', fillColor: '#10b981' },
};

function initMap() {
  const mapElement = qs('#jd-complaint-map');
  if (!window.L) {
    mapElement.textContent = 'Interactive map tiles are unavailable. Use the marker results below.';
    mapElement.setAttribute('role', 'status');
    return;
  }
  map = window.L.map(mapElement, { scrollWheelZoom: false }).setView([18.5204, 73.8567], 12);

  const primaryTiles = window.L.tileLayer(
    'https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}',
    {
      maxZoom: 19,
      attribution: 'Tiles &copy; Esri &mdash; Source: Esri, HERE, Garmin, OpenStreetMap contributors',
    }
  );

  let switchedFallback = false;
  primaryTiles.on('tileerror', () => {
    if (switchedFallback) return;
    switchedFallback = true;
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

  map.on('click', (event) => {
    const latInput = qs('#jd-nearby-lat');
    const lngInput = qs('#jd-nearby-lng');
    if (latInput && lngInput) {
      latInput.value = event.latlng.lat.toFixed(5);
      lngInput.value = event.latlng.lng.toFixed(5);
    }
  });
}

function renderMarkers(issues) {
  if (!map || !markerLayer) return;
  markerLayer.clearLayers();
  const coordinates = [];
  for (const issue of issues) {
    if (!Number.isFinite(issue.latitude) || !Number.isFinite(issue.longitude)) continue;
    const position = [issue.latitude, issue.longitude];
    coordinates.push(position);
    const markerStyle = STATUS_MARKER_STYLE[issue.status] || {
      color: '#06666a',
      fillColor: '#087e83',
    };
    const issueHref = `/admin/issue.html?id=${encodeURIComponent(issue.id || issue._id || '')}`;
    const popup = `
      <strong>${escapeHtml(issue.title || 'Complaint')}</strong><br />
      <span>${escapeHtml(issue.ticketId || 'Ticket unavailable')} · ${escapeHtml((issue.status || 'pending').replaceAll('_', ' '))}</span><br />
      <span>${escapeHtml(issue.wardName || 'Unassigned')}</span><br />
      <a href="${issueHref}">Review complaint</a>
    `;
    window.L.circleMarker(position, {
      radius: 8,
      color: markerStyle.color,
      fillColor: markerStyle.fillColor,
      fillOpacity: 0.9,
      weight: 2,
    })
      .bindPopup(popup)
      .addTo(markerLayer);
  }
  if (coordinates.length > 1) {
    map.fitBounds(coordinates, { padding: [32, 32], maxZoom: 14 });
  } else if (coordinates.length === 1) {
    map.setView(coordinates[0], 14);
  } else {
    map.setView([18.5204, 73.8567], 12);
  }
  window.setTimeout(() => map?.invalidateSize(), 360);
}

function renderResults(issues) {
  const container = qs('#jd-map-results');
  if (!issues.length) {
    container.innerHTML = `
      <div class="jd-empty-state">
        <div class="jd-empty-icon"><i class="bi bi-geo-alt" aria-hidden="true"></i></div>
        <h3 class="h6 mb-1">No mapped complaints found</h3>
        <p class="small jd-text-muted mb-0">Try another filter or nearby search.</p>
      </div>
    `;
    return;
  }
  container.innerHTML = `
    <div class="table-responsive">
      <table class="jd-table jd-table-responsive">
        <caption class="visually-hidden">Complaints represented by map markers</caption>
        <thead><tr><th scope="col">Ticket / complaint</th><th scope="col">Status</th><th scope="col">Ward</th><th scope="col">Coordinates</th><th scope="col">Received</th></tr></thead>
        <tbody>
          ${issues
            .map(
              (issue) => `
                <tr>
                  <td data-label="Ticket / complaint"><a href="/admin/issue.html?id=${encodeURIComponent(issue.id || issue._id || '')}" class="fw-semibold text-decoration-none">${escapeHtml(issue.title || 'Untitled complaint')}</a><div class="jd-text-xs jd-text-muted">${escapeHtml(issue.ticketId || 'Ticket unavailable')}</div></td>
                  <td data-label="Status">${renderStatusBadge(issue.status || 'pending')}</td>
                  <td data-label="Ward">${escapeHtml(issue.wardName || 'Unassigned')}</td>
                  <td data-label="Coordinates">${Number(issue.latitude).toFixed(5)}, ${Number(issue.longitude).toFixed(5)}${Number.isFinite(issue.distanceKm) ? ` · ${issue.distanceKm} km away` : ''}</td>
                  <td data-label="Received" class="jd-text-xs jd-text-muted">${escapeHtml(formatDateTime(issue.createdAt))}</td>
                </tr>
              `
            )
            .join('')}
        </tbody>
      </table>
    </div>
  `;
}

async function loadMapIssues(params = {}) {
  lastSearch = () => loadMapIssues(params);
  qs('#jd-map-error').classList.add('d-none');
  qs('#jd-map-summary').textContent = 'Loading map markers…';
  try {
    const { issues, meta } = await adminService.listMapIssues({ limit: 500, ...params });
    renderMarkers(issues);
    renderResults(issues);
    qs('#jd-map-summary').textContent =
      `${formatNumber(issues.length)} mapped complaint${issues.length === 1 ? '' : 's'} shown${meta?.limit ? ` (maximum ${meta.limit})` : ''}.`;
  } catch (error) {
    const parsed = extractApiError(error);
    qs('#jd-map-summary').textContent = '';
    qs('#jd-map-error').innerHTML =
      `${escapeHtml(parsed.message)} <button type="button" id="jd-map-retry" class="jd-btn jd-btn-outline jd-btn-sm ms-2">Retry</button>`;
    qs('#jd-map-error').classList.remove('d-none');
    qs('#jd-map-retry').addEventListener('click', () => lastSearch());
  }
}

async function searchNearby(event) {
  event.preventDefault();
  const form = event.currentTarget;
  const lat = Number(form.lat.value);
  const lng = Number(form.lng.value);
  const radius = Number(form.radius.value);
  if (
    !Number.isFinite(lat) ||
    lat < -90 ||
    lat > 90 ||
    !Number.isFinite(lng) ||
    lng < -180 ||
    lng > 180 ||
    !Number.isFinite(radius) ||
    radius <= 0 ||
    radius > 50
  ) {
    qs('#jd-map-error').textContent = 'Enter valid coordinates and a radius from 0.01 to 50 km.';
    qs('#jd-map-error').classList.remove('d-none');
    return;
  }
  lastSearch = async () => {
    const { issues } = await adminService.findNearbyIssues({ lat, lng, radius });
    renderMarkers(issues);
    renderResults(issues);
    qs('#jd-map-summary').textContent =
      `${formatNumber(issues.length)} complaint${issues.length === 1 ? '' : 's'} within ${radius} km.`;
  };
  qs('#jd-map-error').classList.add('d-none');
  qs('#jd-map-summary').textContent = 'Searching nearby complaints…';
  try {
    await lastSearch();
  } catch (error) {
    const parsed = extractApiError(error);
    qs('#jd-map-summary').textContent = '';
    qs('#jd-map-error').innerHTML =
      `${escapeHtml(parsed.message)} <button type="button" id="jd-map-retry" class="jd-btn jd-btn-outline jd-btn-sm ms-2">Retry</button>`;
    qs('#jd-map-error').classList.remove('d-none');
    qs('#jd-map-retry').addEventListener('click', () => lastSearch());
  }
}

async function initPage() {
  const user = await requireAuthGuard({ roles: ['admin'] });
  if (!user) return;
  initAdminShell({ activeKey: 'map', pageTitle: 'Live Complaint Map', user });
  initMap();
  try {
    const wards = await listWards();
    qs('#jd-map-ward').insertAdjacentHTML(
      'beforeend',
      wards
        .map(
          (ward) =>
            `<option value="${escapeHtml(ward.id || ward._id)}">${escapeHtml(ward.code ? `${ward.code} — ${ward.name}` : ward.name)}</option>`
        )
        .join('')
    );
  } catch {
    qs('#jd-map-error').textContent = 'Ward filter options are temporarily unavailable.';
    qs('#jd-map-error').classList.remove('d-none');
  }
  const submitFilters = () => {
    const form = qs('#jd-map-filter-form');
    qs('#jd-map-end').setCustomValidity('');
    if (form.startDate.value && form.endDate.value && form.startDate.value > form.endDate.value) {
      qs('#jd-map-end').setCustomValidity('End date must be on or after start date.');
      qs('#jd-map-end').reportValidity();
      return;
    }
    loadMapIssues({
      status: form.status.value,
      category: form.category.value,
      ward: form.ward.value,
      startDate: form.startDate.value,
      endDate: form.endDate.value,
    });
  };

  qs('#jd-map-filter-form').addEventListener('submit', (event) => {
    event.preventDefault();
    submitFilters();
  });
  ['#jd-map-status', '#jd-map-category', '#jd-map-ward', '#jd-map-start', '#jd-map-end'].forEach(
    (selector) => {
      qs(selector).addEventListener('change', submitFilters);
    }
  );
  ['#jd-map-start', '#jd-map-end'].forEach((selector) => {
    qs(selector).addEventListener('input', () => qs('#jd-map-end').setCustomValidity(''));
  });
  qs('#jd-map-reset').addEventListener('click', () => {
    window.setTimeout(() => {
      qs('#jd-map-end').setCustomValidity('');
      loadMapIssues({});
    }, 0);
  });
  qs('#jd-nearby-form').addEventListener('submit', searchNearby);
  await loadMapIssues({});
}

initPage();
