import { Location } from '../models/Location.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { sendSuccess } from '../utils/response.js';

export const listWards = asyncHandler(async (_req, res) => {
  const wards = await Location.find({ isActive: true })
    .select('name code city centroid')
    .sort({ code: 1, name: 1 })
    .lean();

  return sendSuccess(res, {
    wards: wards.map((ward) => ({
      id: ward._id.toString(),
      name: ward.name,
      code: ward.code,
      city: ward.city,
      centroid: ward.centroid || null,
    })),
  });
});

export const geolocateApproximate = asyncHandler(async (_req, res) => {
  const fallback = { lat: 18.5204, lng: 73.8567, city: 'Pune', source: 'city_center' };
  try {
    const response = await fetch('https://ipapi.co/json/', {
      headers: { Accept: 'application/json' },
      signal: AbortSignal.timeout(2500),
    });
    if (response.ok) {
      const data = await response.json();
      const lat = Number(data?.latitude);
      const lng = Number(data?.longitude);
      if (Number.isFinite(lat) && Number.isFinite(lng)) {
        return sendSuccess(res, {
          lat: Number(lat.toFixed(6)),
          lng: Number(lng.toFixed(6)),
          city: data.city || 'Detected area',
          source: 'ip_lookup',
        });
      }
    }
  } catch {
    // Fall back to city center when offline or rate-limited
  }
  return sendSuccess(res, fallback);
});
