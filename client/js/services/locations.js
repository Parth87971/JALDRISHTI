import { api } from '../core/api.js';

/**
 * Fetch active city wards for profile and registration dropdowns.
 */
export async function listWards() {
  const response = await api.get('/locations/wards', {
    skipAuthRedirect: true,
    skipErrorToast: true,
  });
  return response.data.data.wards || [];
}

/**
 * Best-effort approximate location lookup when browser GPS is unavailable.
 */
export async function getApproximateLocation() {
  const response = await api.get('/locations/geolocate', {
    skipAuthRedirect: true,
    skipErrorToast: true,
  });
  return response.data.data;
}
