import { requireAuthGuard } from '../core/guard.js';
import { initNavbar } from '../ui/navbar.js';
import { qs } from '../utils/dom.js';
import { listWards } from '../services/locations.js';
import { createIssue, getUploadSignature, uploadToCloudinary } from '../services/issues.js';

const MAX_IMAGES = 3;
const MAX_FILE_SIZE_MB = 5;
const ALLOWED_TYPES = ['image/jpeg', 'image/png', 'image/webp'];

let uploadedImages = []; // { url, publicId, width, height, name }
let currentLat = null;
let currentLng = null;
let wardsList = [];
let reportMap = null;
let reportPin = null;

function setReportPin(lat, lng, { animate = true } = {}) {
  if (!reportMap || !window.L || !Number.isFinite(lat) || !Number.isFinite(lng)) return;
  if (!reportPin) {
    const pinIcon = window.L.divIcon({
      className: 'jd-map-pin-wrap',
      html: '<span class="jd-map-pin" aria-hidden="true"></span>',
      iconSize: [24, 24],
      iconAnchor: [12, 12],
    });
    reportPin = window.L.marker([lat, lng], { draggable: true, icon: pinIcon }).addTo(reportMap);
    reportPin.on('dragend', () => {
      const pos = reportPin.getLatLng();
      currentLat = parseFloat(pos.lat.toFixed(6));
      currentLng = parseFloat(pos.lng.toFixed(6));
      qs('#lat-hidden').value = currentLat;
      qs('#lng-hidden').value = currentLng;
      qs('#lat').value = currentLat;
      qs('#lng').value = currentLng;
      qs('#coords-error').classList.add('d-none');
      prefillAddressFromCoords(currentLat, currentLng);
    });
  } else {
    reportPin.setLatLng([lat, lng]);
  }
  const targetZoom = Math.max(reportMap.getZoom(), 15);
  if (animate) {
    reportMap.flyTo([lat, lng], targetZoom, { duration: 0.85, easeLinearity: 0.25 });
  } else {
    reportMap.setView([lat, lng], targetZoom);
  }
}

async function prefillAddressFromCoords(lat, lng) {
  const addressInput = qs('#address');
  if (!addressInput || addressInput.value.trim()) return;
  try {
    const res = await fetch(
      `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${encodeURIComponent(lat)}&lon=${encodeURIComponent(lng)}`,
      { headers: { Accept: 'application/json' } }
    );
    if (!res.ok) return;
    const data = await res.json();
    const a = data?.address || {};
    const parts = [a.road || a.pedestrian || a.neighbourhood, a.suburb || a.city_district || a.city]
      .filter(Boolean)
      .slice(0, 2);
    if (parts.length && !addressInput.value.trim()) {
      addressInput.value = parts.join(', ').slice(0, 200);
    }
  } catch {
    // Reverse geocoding is best-effort only
  }
}

function initReportMap(showLocStatus) {
  const mapEl = qs('#jd-report-map');
  if (!mapEl || !window.L) return;
  reportMap = window.L.map(mapEl, { scrollWheelZoom: false }).setView([18.5204, 73.8567], 12);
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
    reportMap.removeLayer(primaryTiles);
    window.L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '&copy; OpenStreetMap contributors',
    }).addTo(reportMap);
  });
  primaryTiles.addTo(reportMap);

  reportMap.on('click', (event) => {
    currentLat = parseFloat(event.latlng.lat.toFixed(6));
    currentLng = parseFloat(event.latlng.lng.toFixed(6));
    qs('#lat-hidden').value = currentLat;
    qs('#lng-hidden').value = currentLng;
    qs('#lat').value = currentLat;
    qs('#lng').value = currentLng;
    setReportPin(currentLat, currentLng);
    showLocStatus(`Location pinned on map: ${currentLat}, ${currentLng} (drag pin to adjust)`, 'success');
    qs('#coords-error').classList.add('d-none');
    prefillAddressFromCoords(currentLat, currentLng);
  });

  window.setTimeout(() => reportMap?.invalidateSize(), 360);
}

initNavbar('report');

(async () => {
  await requireAuthGuard({ roles: ['citizen', 'admin'] });
  await loadWards();
  initForm();
})();

async function loadWards() {
  try {
    wardsList = await listWards();
    const select = qs('#wardId');
    for (const ward of wardsList) {
      const opt = document.createElement('option');
      opt.value = ward.id || ward._id;
      opt.textContent = `Ward ${ward.code || ''} – ${ward.name}`;
      select.appendChild(opt);
    }
    select.addEventListener('change', () => {
      const selected = wardsList.find((w) => (w.id || w._id) === select.value);
      const coords = selected?.centroid?.coordinates;
      if (reportMap && Array.isArray(coords) && coords.length === 2) {
        const [lng, lat] = coords.map(Number);
        if (Number.isFinite(lat) && Number.isFinite(lng)) {
          reportMap.flyTo([lat, lng], 14, { duration: 0.75 });
        }
      }
    });
  } catch {
    // wards are optional — ignore load failure
  }
}

function initForm() {
  const form = qs('#report-form');
  const gpsBtn = qs('#gps-btn');
  const manualBtn = qs('#manual-loc-btn');
  const manualFields = qs('#manual-loc-fields'); // eslint-disable-line no-unused-vars
  const locStatus = qs('#location-status');
  const descTextarea = qs('#description');
  const descCount = qs('#desc-count');
  const imageInput = qs('#image-input');
  const dropzoneTrigger = qs('#dropzone-trigger');
  const submitBtn = qs('#submit-btn');
  const submitLabel = qs('#submit-label');
  const submitSpinner = qs('#submit-spinner');
  const reportAnotherBtn = qs('#report-another-btn');

  // Description character counter
  descTextarea.addEventListener('input', () => {
    descCount.textContent = descTextarea.value.length;
  });

  initReportMap(showLocStatus);

  // Exact GPS + Area Search (never overwrites with wrong city-center approximation)
  const applyLocation = (lat, lng, message, tone = 'success', { skipPrefill = false } = {}) => {
    currentLat = parseFloat(Number(lat).toFixed(6));
    currentLng = parseFloat(Number(lng).toFixed(6));
    qs('#lat-hidden').value = currentLat;
    qs('#lng-hidden').value = currentLng;
    qs('#lat').value = currentLat;
    qs('#lng').value = currentLng;
    qs('#coords-error').classList.add('d-none');
    setReportPin(currentLat, currentLng, { animate: true });
    showLocStatus(message, tone);
    if (!skipPrefill) prefillAddressFromCoords(currentLat, currentLng);
    showManualFields(false);
    gpsBtn.disabled = false;
    gpsBtn.innerHTML =
      '<i class="bi bi-geo-alt-fill" aria-hidden="true"></i> <span>Update GPS Location</span>';
  };

  const searchAddressOnMap = async () => {
    const query = qs('#address')?.value.trim();
    const searchBtn = qs('#address-search-btn');
    if (!query || query.length < 2) {
      showLocStatus('Enter an area, street, or landmark (e.g. Alandi, Pune) to find it on the map.', 'warning');
      qs('#address')?.focus();
      return;
    }
    if (searchBtn) searchBtn.disabled = true;
    showLocStatus(`Searching map for "${query}"…`, 'secondary');
    try {
      const url = `https://nominatim.openstreetmap.org/search?format=jsonv2&countrycodes=in&limit=1&q=${encodeURIComponent(query)}`;
      const res = await fetch(url, { headers: { Accept: 'application/json' } });
      if (!res.ok) throw new Error('Search service unavailable');
      const results = await res.json();
      if (!Array.isArray(results) || !results.length) {
        showLocStatus(`Could not find "${query}". Try adding city name (e.g. "Alandi, Pune") or click on the map.`, 'warning');
        return;
      }
      const match = results[0];
      const lat = Number(match.lat);
      const lng = Number(match.lon);
      if (!Number.isFinite(lat) || !Number.isFinite(lng)) throw new Error('Invalid coordinates');
      applyLocation(
        lat,
        lng,
        `Pinned ${match.display_name.split(',').slice(0, 3).join(',')} (${lat.toFixed(5)}, ${lng.toFixed(5)}) — drag pin to fine-tune.`,
        'success',
        { skipPrefill: true }
      );
    } catch {
      showLocStatus('Address search failed. Click directly on the map or enter coordinates manually.', 'warning');
    } finally {
      if (searchBtn) searchBtn.disabled = false;
    }
  };

  qs('#address-search-btn')?.addEventListener('click', searchAddressOnMap);
  qs('#address')?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      searchAddressOnMap();
    }
  });

  const requestNetworkGps = () =>
    new Promise((resolve, reject) => {
      navigator.geolocation.getCurrentPosition(resolve, reject, {
        enableHighAccuracy: false,
        maximumAge: 300000,
        timeout: 12000,
      });
    });

  const requestWatchGps = () =>
    new Promise((resolve, reject) => {
      let settled = false;
      const watchId = navigator.geolocation.watchPosition(
        (pos) => {
          if (settled) return;
          settled = true;
          navigator.geolocation.clearWatch(watchId);
          resolve(pos);
        },
        (err) => {
          if (settled) return;
          settled = true;
          navigator.geolocation.clearWatch(watchId);
          reject(err);
        },
        { enableHighAccuracy: false, maximumAge: 300000, timeout: 5000 }
      );
      window.setTimeout(() => {
        if (!settled) {
          settled = true;
          navigator.geolocation.clearWatch(watchId);
          reject(new Error('Location lookup timed out'));
        }
      }, 5200);
    });

  const detectExactLocation = async () => {
    if (!navigator.geolocation) {
      showLocStatus(
        'Browser geolocation is unavailable. Type your area above (e.g. Alandi, Pune) and click "Find on Map", or click the map.',
        'warning'
      );
      return;
    }

    gpsBtn.disabled = true;
    gpsBtn.innerHTML =
      '<span class="spinner-border spinner-border-sm me-1"></span>Detecting exact location…';

    try {
      let pos;
      try {
        pos = await requestNetworkGps();
      } catch (firstErr) {
        if (firstErr?.code === 1) throw firstErr;
        pos = await requestWatchGps();
      }
      const acc = Number.isFinite(pos.coords.accuracy)
        ? ` (±${Math.round(pos.coords.accuracy)}m)`
        : '';
      applyLocation(
        pos.coords.latitude,
        pos.coords.longitude,
        `Exact location detected: ${pos.coords.latitude.toFixed(6)}, ${pos.coords.longitude.toFixed(6)}${acc}`
      );
    } catch (err) {
      gpsBtn.disabled = false;
      gpsBtn.innerHTML =
        '<i class="bi bi-geo-alt-fill" aria-hidden="true"></i> <span>Use My GPS Location</span>';

      if (err?.code === 1) {
        let permState = 'prompt';
        try {
          if (navigator.permissions?.query) {
            const perm = await navigator.permissions.query({ name: 'geolocation' });
            permState = perm.state;
          }
        } catch {
          // Ignore permissions API errors
        }

        if (permState === 'granted') {
          showLocStatus(
            'Site permission is Allowed, but Chrome/Windows OS blocked the location fix ("User denied Geolocation"). Fully close Chrome (or run chrome://restart) after enabling Windows Location, or type your area (e.g. "Alandi, Pune") and click "Find on Map".',
            'warning'
          );
        } else {
          showLocStatus(
            'Location permission was denied in Chrome. Click the icon left of localhost:5000 → Allow Location, or type your area (e.g. "Alandi, Pune") and click "Find on Map".',
            'warning'
          );
        }
        return;
      }

      const reason = err?.message ? ` (${err.message})` : '';
      showLocStatus(
        `Device GPS unavailable${reason}. Type your area (e.g. "Alandi, Pune") and click "Find on Map", or click directly on the map.`,
        'warning'
      );
    }
  };

  gpsBtn.addEventListener('click', detectExactLocation);

  // Manual location toggle
  manualBtn.addEventListener('click', () => {
    showManualFields(true);
    locStatus.classList.add('d-none');
  });

  // Sync manual lat/lng inputs to hidden fields
  ['lat', 'lng'].forEach((field) => {
    qs(`#${field}`).addEventListener('input', () => {
      const val = parseFloat(qs(`#${field}`).value);
      if (field === 'lat') currentLat = isNaN(val) ? null : val;
      else currentLng = isNaN(val) ? null : val;
      qs(`#${field}-hidden`).value = isNaN(val) ? '' : val;
      if (Number.isFinite(currentLat) && Number.isFinite(currentLng)) {
        setReportPin(currentLat, currentLng);
      }
    });
  });

  // Image picker
  dropzoneTrigger.addEventListener('click', () => imageInput.click());
  imageInput.addEventListener('change', () => handleFileSelection(imageInput.files));

  // Drag and drop
  dropzoneTrigger.addEventListener('dragover', (e) => {
    e.preventDefault();
    dropzoneTrigger.classList.add('border-primary');
  });
  dropzoneTrigger.addEventListener('dragleave', () =>
    dropzoneTrigger.classList.remove('border-primary')
  );
  dropzoneTrigger.addEventListener('drop', (e) => {
    e.preventDefault();
    dropzoneTrigger.classList.remove('border-primary');
    handleFileSelection(e.dataTransfer.files);
  });

  reportAnotherBtn?.addEventListener('click', () => {
    qs('#success-panel').classList.add('d-none');
    form.classList.remove('d-none');
    form.reset();
    uploadedImages = [];
    currentLat = null;
    currentLng = null;
    qs('#image-preview-row').innerHTML = '';
    descCount.textContent = '0';
    showManualFields(false);
    locStatus.classList.add('d-none');
  });

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    clearErrors();

    const title = qs('#title').value.trim();
    const category = qs('#category').value;
    const severity = qs('#severity').value;
    const description = qs('#description').value.trim();
    const address = qs('#address').value.trim();
    const wardId = qs('#wardId').value || undefined;
    const lat = currentLat;
    const lng = currentLng;

    let valid = true;

    if (!title || title.length < 5) {
      showFieldError('title', 'Title must be at least 5 characters.');
      valid = false;
    }
    if (!category) {
      showFieldError('category', 'Please select a category.');
      valid = false;
    }
    if (!severity) {
      showFieldError('severity', 'Please select severity.');
      valid = false;
    }
    if (!description || description.length < 10) {
      showFieldError('description', 'Description must be at least 10 characters.');
      valid = false;
    }
    if (lat === null || lng === null || isNaN(lat) || isNaN(lng)) {
      qs('#coords-error').classList.remove('d-none');
      valid = false;
    }

    if (!valid) return;

    setSubmitting(true, submitBtn, submitLabel, submitSpinner);

    try {
      // Upload images if any pending
      const images = await uploadPendingImages();

      const issue = await createIssue({
        title,
        category,
        severity,
        description,
        lat,
        lng,
        address: address || '',
        wardId,
        images,
      });

      qs('#ticket-id-display').textContent = issue.ticketId;
      form.classList.add('d-none');
      qs('#success-panel').classList.remove('d-none');
    } catch (err) {
      const payload = err?.response?.data?.error;
      const msg = payload?.message || err?.message || 'Failed to submit report. Please try again.';
      showFormAlert(msg, 'danger');
      if (Array.isArray(payload?.details)) {
        for (const d of payload.details) {
          const field = d.field?.replace(/^body\./, '');
          if (field) showFieldError(field, d.message);
        }
      }
    } finally {
      setSubmitting(false, submitBtn, submitLabel, submitSpinner);
    }
  });
}

async function uploadPendingImages() {
  const files = Array.from(uploadedImages).filter((img) => img.file);
  if (files.length === 0)
    return uploadedImages
      .filter((img) => img.url)
      .map(({ url, publicId, width, height }) => ({ url, publicId, width, height }));

  const sig = await getUploadSignature().catch((err) => {
    if (err?.response?.status === 503) {
      throw new Error('Image uploads are temporarily unavailable. Your report was not submitted.');
    }
    throw new Error('Could not prepare image uploads. Your report was not submitted.');
  });

  const progressBar = qs('#upload-progress-bar');
  const progressLabel = qs('#upload-progress-label');
  const progressArea = qs('#upload-progress');
  progressArea.classList.remove('d-none');
  progressBar.style.width = '0%';

  const results = [];
  try {
    for (let i = 0; i < files.length; i++) {
      progressLabel.textContent = `Uploading image ${i + 1} of ${files.length}…`;
      try {
        const result = await uploadToCloudinary(files[i].file, sig, (pct) => {
          progressBar.style.width = `${Math.round(((i + pct / 100) / files.length) * 100)}%`;
        });
        results.push(result);
      } catch {
        throw new Error(
          `Image ${files[i].name} could not be uploaded. Your report was not submitted.`
        );
      }
    }
    return results;
  } finally {
    progressArea.classList.add('d-none');
  }
}

function handleFileSelection(fileList) {
  const uploadError = qs('#upload-error');
  uploadError.classList.add('d-none');

  const remaining = MAX_IMAGES - uploadedImages.filter((img) => !img.removed).length;
  if (fileList.length > remaining) {
    uploadError.textContent = `You can attach up to ${MAX_IMAGES} images. Only the remaining ${remaining} image slot${remaining === 1 ? '' : 's'} will be used.`;
    uploadError.classList.remove('d-none');
  }
  const files = Array.from(fileList).slice(0, remaining);

  for (const file of files) {
    if (!ALLOWED_TYPES.includes(file.type)) {
      uploadError.textContent = `"${file.name}" is not a supported image type (JPG, PNG, WEBP).`;
      uploadError.classList.remove('d-none');
      continue;
    }
    if (file.size > MAX_FILE_SIZE_MB * 1024 * 1024) {
      uploadError.textContent = `"${file.name}" exceeds ${MAX_FILE_SIZE_MB} MB.`;
      uploadError.classList.remove('d-none');
      continue;
    }

    const id = `img-${Date.now()}-${Math.random().toString(36).slice(2)}`;
    uploadedImages.push({ id, file, name: file.name });

    const reader = new FileReader();
    reader.onload = (e) => {
      addImagePreview(id, e.target.result, file.name);
    };
    reader.readAsDataURL(file);
  }
}

function addImagePreview(id, src, name) {
  const row = qs('#image-preview-row');
  const wrapper = document.createElement('div');
  wrapper.className = 'position-relative';
  wrapper.id = `preview-${id}`;
  wrapper.innerHTML = `
    <img src="${src}" alt="${name}" class="rounded" style="width:80px;height:80px;object-fit:cover;" />
    <button type="button" class="btn btn-danger btn-sm position-absolute top-0 end-0 p-0" style="width:20px;height:20px;line-height:1;" aria-label="Remove image" data-remove-id="${id}">
      <i class="bi bi-x" aria-hidden="true"></i>
    </button>
  `;
  wrapper.querySelector('[data-remove-id]').addEventListener('click', () => {
    uploadedImages = uploadedImages.filter((img) => img.id !== id);
    wrapper.remove();
  });
  row.appendChild(wrapper);
}

function showManualFields(show) {
  qs('#manual-loc-fields').classList.toggle('d-none', !show);
}

function showLocStatus(msg, type) {
  const el = qs('#location-status');
  el.textContent = msg;
  el.className = `small mb-2 text-${type === 'success' ? 'success' : type === 'warning' ? 'warning' : 'danger'}`;
  el.classList.remove('d-none');
}

function showFieldError(field, msg) {
  const el = qs(`#${field}-error`);
  const input = qs(`#${field}`);
  if (el) el.textContent = msg;
  if (input) {
    input.classList.add('is-invalid');
    if (el) el.classList.remove('d-none');
  }
}

function clearErrors() {
  document.querySelectorAll('.is-invalid').forEach((el) => el.classList.remove('is-invalid'));
  document.querySelectorAll('[id$="-error"]').forEach((el) => {
    el.textContent = '';
  });
  qs('#coords-error').classList.add('d-none');
  qs('#form-alert').classList.add('d-none');
  qs('#upload-error').classList.add('d-none');
}

function showFormAlert(msg, type) {
  const el = qs('#form-alert');
  el.textContent = msg;
  el.className = `alert alert-${type} mb-3`;
}

function setSubmitting(loading, btn, label, spinner) {
  btn.disabled = loading;
  label.classList.toggle('d-none', loading);
  spinner.classList.toggle('d-none', !loading);
}
