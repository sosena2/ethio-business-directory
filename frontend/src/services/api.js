import mockBusinessesFixture from '../mocks/businesses.json';
import mockListingsFixture from '../mocks/listings.json';

const DEFAULT_API_BASE_URL = 'http://localhost:8080';
const DEFAULT_CENTER = { lat: 9.0192, lng: 38.7525 };

let mockBusinesses = structuredClone(mockBusinessesFixture);
let mockListings = structuredClone(mockListingsFixture);
let mockUser = null;
let mockUsers = [
  {
    id: 1,
    username: 'admin',
    email: 'admin@directory.example.et',
    role: 'admin',
    status: 'approved',
    is_active: true,
    is_email_verified: true,
  },
  {
    id: 2,
    username: 'abeba_owner',
    email: 'abeba@directory.example.et',
    role: 'member',
    status: 'pending',
    is_active: false,
    is_email_verified: false,
  },
  {
    id: 3,
    username: 'dawit_tech',
    email: 'dawit@directory.example.et',
    role: 'member',
    status: 'pending',
    is_active: false,
    is_email_verified: false,
  },
];

/**
 * Error raised for failed API requests or invalid responses.
 */
export class ApiError extends Error {
  constructor(message, { status = 0, details = null } = {}) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.details = details;
  }
}

export function getApiBaseUrl() {
  const configured =
    import.meta.env.VITE_API_BASE_URL || import.meta.env.VITE_API_URL;
  return (configured || DEFAULT_API_BASE_URL).replace(/\/+$/, '');
}

export function isMockMode() {
  if (import.meta.env.VITE_USE_MOCKS === 'true') {
    return true;
  }
  if (import.meta.env.VITE_USE_MOCKS === 'false') {
    return false;
  }
  const configured =
    import.meta.env.VITE_API_BASE_URL || import.meta.env.VITE_API_URL;
  return import.meta.env.MODE !== 'test' && !configured;
}

export function resetMockStore() {
  mockBusinesses = structuredClone(mockBusinessesFixture);
  mockListings = structuredClone(mockListingsFixture);
  mockUser = null;
  mockUsers = [
    {
      id: 1,
      username: 'admin',
      email: 'admin@directory.example.et',
      role: 'admin',
      status: 'approved',
      is_active: true,
      is_email_verified: true,
    },
    {
      id: 2,
      username: 'abeba_owner',
      email: 'abeba@directory.example.et',
      role: 'member',
      status: 'pending',
      is_active: false,
      is_email_verified: false,
    },
    {
      id: 3,
      username: 'dawit_tech',
      email: 'dawit@directory.example.et',
      role: 'member',
      status: 'pending',
      is_active: false,
      is_email_verified: false,
    },
  ];
}

function getStorage() {
  if (typeof window === 'undefined' || !window.localStorage) {
    return null;
  }
  return window.localStorage;
}

export function getAuthTokens() {
  const storage = getStorage();
  if (!storage) {
    return { access: null, refresh: null };
  }
  return {
    access: storage.getItem('access_token'),
    refresh: storage.getItem('refresh_token'),
  };
}

export function setAuthTokens({ access, refresh }) {
  const storage = getStorage();
  if (!storage) return;
  if (access) storage.setItem('access_token', access);
  if (refresh) storage.setItem('refresh_token', refresh);
}

export function clearAuthTokens() {
  const storage = getStorage();
  if (!storage) return;
  storage.removeItem('access_token');
  storage.removeItem('refresh_token');
}

function getAuthHeaders() {
  const { access } = getAuthTokens();
  return access ? { Authorization: `Bearer ${access}` } : {};
}

async function parseJsonSafely(response) {
  const text = await response.text();
  if (!text) {
    return null;
  }
  try {
    return JSON.parse(text);
  } catch {
    return { message: text };
  }
}

function extractErrorMessage(payload, fallback) {
  if (payload && typeof payload === 'object') {
    if (typeof payload.detail === 'string') {
      return payload.detail;
    }
    if (typeof payload.message === 'string') {
      return payload.message;
    }
    if (typeof payload.error === 'string') {
      return payload.error;
    }
    const firstField = Object.values(payload)[0];
    if (Array.isArray(firstField) && typeof firstField[0] === 'string') {
      return firstField[0];
    }
  }
  return fallback;
}

/**
 * Normalizes backend (Core API / GeoDjango) and mock business objects into one shape.
 */
export function normalizeBusiness(raw) {
  if (!raw || typeof raw !== 'object') {
    return raw;
  }

  const coords = Array.isArray(raw.location?.coordinates)
    ? raw.location.coordinates
    : null;

  const lat = Number(raw.lat ?? raw.latitude ?? coords?.[1] ?? DEFAULT_CENTER.lat);
  const lng = Number(raw.lng ?? raw.longitude ?? coords?.[0] ?? DEFAULT_CENTER.lng);
  const rawRating = raw.rating;
  const rawReviewCount = raw.reviewCount ?? raw.review_count;

  return {
    ...raw,
    id: String(raw.id),
    name: raw.name || 'Unnamed Business',
    category:
      raw.category_name ||
      (typeof raw.category === 'string' ? raw.category : raw.category?.name) ||
      'General',
    sub_city:
      raw.sub_city_name ||
      (typeof raw.sub_city === 'string' ? raw.sub_city : raw.sub_city?.name) ||
      raw.area ||
      '',
    city: raw.city || raw.region_name || 'Addis Ababa',
    region: raw.region_name || raw.region || 'Addis Ababa',
    address: raw.address || '',
    phone: raw.phone || '',
    email: raw.email || '',
    status: String(raw.status || 'approved').toLowerCase(),
    lat: Number.isFinite(lat) ? lat : DEFAULT_CENTER.lat,
    lng: Number.isFinite(lng) ? lng : DEFAULT_CENTER.lng,
    rating:
      rawRating !== undefined && rawRating !== null && Number.isFinite(Number(rawRating))
        ? Number(rawRating)
        : null,
    reviewCount:
      rawReviewCount !== undefined && rawReviewCount !== null
        ? Number(rawReviewCount)
        : null,
    description: raw.description || '',
    distanceKm:
      raw.distance_km !== undefined ? Number(raw.distance_km) : raw.distanceKm,
    created_at: raw.created_at || new Date().toISOString().slice(0, 10),
  };
}

async function tryRefreshAccessToken() {
  const { refresh } = getAuthTokens();
  if (!refresh) return null;

  try {
    const response = await fetch(`${getApiBaseUrl()}/api/auth/token/refresh/`, {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ refresh }),
    });
    if (!response.ok) {
      clearAuthTokens();
      return null;
    }
    const data = await parseJsonSafely(response);
    if (data?.access) {
      setAuthTokens({ access: data.access, refresh: data.refresh || refresh });
      return data.access;
    }
  } catch {
    return null;
  }
  return null;
}

/**
 * Fetch wrapper configured with base URL, JSON serialization, JWT auth/refresh, and error normalization.
 */
export async function apiRequest(path, options = {}) {
  const normalizedPath = path.startsWith('/') ? path : `/${path}`;
  const url = `${getApiBaseUrl()}${normalizedPath}`;
  const { headers = {}, body, responseType = 'json', skipAuthRetry = false, ...rest } = options;

  const requestHeaders = {
    Accept: responseType === 'blob' ? '*/*' : 'application/json',
    ...getAuthHeaders(),
    ...headers,
  };

    let serializedBody = body;
  if (body !== undefined) {
    if (typeof body !== 'string') {
      serializedBody = JSON.stringify(body);
    }
    if (!requestHeaders['Content-Type']) {
      requestHeaders['Content-Type'] = 'application/json';
    }
  }

  let response;
  try {
    response = await fetch(url, {
      ...rest,
      headers: requestHeaders,
      body: serializedBody,
    });
  } catch (err) {
    throw new ApiError(
      err?.message ? `Network error: ${err.message}` : 'Network request failed',
      { status: 0, details: err }
    );
  }

  if (
    response.status === 401 &&
    !skipAuthRetry &&
    !normalizedPath.startsWith('/api/auth/token')
  ) {
    const renewed = await tryRefreshAccessToken();
    if (renewed) {
      return apiRequest(path, { ...options, skipAuthRetry: true });
    }
  }

  if (!response.ok) {
    const payload = await parseJsonSafely(response);
    const fallback = `Request failed with status ${response.status}`;
    throw new ApiError(extractErrorMessage(payload, fallback), {
      status: response.status,
      details: payload,
    });
  }

  if (responseType === 'blob') {
    const blob = await response.blob();
    const disposition = response.headers?.get?.('Content-Disposition') || '';
    const match = disposition.match(/filename="?([^"]+)"?/i);
    return { blob, filename: match?.[1] || null };
  }

  return parseJsonSafely(response);
}

function buildQuery(params) {
  const search = new URLSearchParams();
  Object.entries(params).forEach(([key, value]) => {
    if (value !== undefined && value !== null && String(value).trim() !== '') {
      search.set(key, String(value));
    }
  });
  const qs = search.toString();
  return qs ? `?${qs}` : '';
}

/* Authentication */
export async function loginUser({ username, password }) {
  if (isMockMode()) {
    const role = username.toLowerCase().includes('admin') ? 'admin' : 'member';
    mockUser = {
      id: role === 'admin' ? 1 : 2,
      username,
      email: `${username}@example.et`,
      role,
    };
    setAuthTokens({ access: 'mock-access-token', refresh: 'mock-refresh-token' });
    return mockUser;
  }

  const tokens = await apiRequest('/api/auth/token/', {
    method: 'POST',
    body: { username, password },
    skipAuthRetry: true,
  });
  setAuthTokens({ access: tokens.access, refresh: tokens.refresh });
  return getCurrentUser();
}

export async function registerAccount({ username, email, password }) {
  if (isMockMode()) {
    return { id: 99, username, email, role: 'member' };
  }
  return apiRequest('/api/auth/register/', {
    method: 'POST',
    body: { username, email, password },
    skipAuthRetry: true,
  });
}

export async function verifyEmailOtp({ email, code }) {
  if (isMockMode()) {
    return { detail: 'Email verified successfully. You can now log in.' };
  }
  return apiRequest('/api/auth/verify-otp/', {
    method: 'POST',
    body: { email, code },
    skipAuthRetry: true,
  });
}

export async function resendEmailOtp({ email }) {
  if (isMockMode()) {
    return { detail: 'If the account requires verification, a code will be sent.' };
  }
  return apiRequest('/api/auth/resend-otp/', {
    method: 'POST',
    body: { email },
    skipAuthRetry: true,
  });
}

export async function getCurrentUser() {
  if (isMockMode()) {
    const { access } = getAuthTokens();
    if (!access) {
      throw new ApiError('Authentication required', { status: 401 });
    }
    return (
      mockUser || {
        id: 2,
        username: 'member',
        email: 'member@example.et',
        role: 'member',
      }
    );
  }
  return apiRequest('/api/auth/me/', { method: 'GET' });
}

export function logoutUser() {
  mockUser = null;
  clearAuthTokens();
}

export async function getUsers({ status = '' } = {}) {
  if (isMockMode()) {
    const filtered = status
      ? mockUsers.filter((u) => u.status === status.toLowerCase())
      : mockUsers;
    return structuredClone(filtered);
  }
  const query = buildQuery({ status });
  const data = await apiRequest(`/api/auth/users/${query}`, { method: 'GET' });
  return Array.isArray(data) ? data : data?.results || [];
}

export async function approveUser(userId) {
  if (isMockMode()) {
    mockUsers = mockUsers.map((u) =>
      String(u.id) === String(userId)
        ? { ...u, status: 'approved', is_active: true, is_email_verified: true }
        : u
    );
    const updated = mockUsers.find((u) => String(u.id) === String(userId));
    if (!updated) throw new ApiError('User not found', { status: 404 });
    return structuredClone(updated);
  }
  return apiRequest(`/api/auth/users/${userId}/approve/`, { method: 'PATCH' });
}

export async function rejectUser(userId) {
  if (isMockMode()) {
    mockUsers = mockUsers.map((u) =>
      String(u.id) === String(userId)
        ? { ...u, status: 'rejected', is_active: false }
        : u
    );
    const updated = mockUsers.find((u) => String(u.id) === String(userId));
    if (!updated) throw new ApiError('User not found', { status: 404 });
    return structuredClone(updated);
  }
  return apiRequest(`/api/auth/users/${userId}/reject/`, { method: 'PATCH' });
}

/* Reference Lookups */
export async function getCategories() {
  if (isMockMode()) {
    const names = Array.from(
      new Set(mockBusinesses.map((b) => b.category).filter(Boolean))
    ).sort();
    return names.map((name, index) => ({ id: index + 1, name }));
  }
  const data = await apiRequest('/api/businesses/categories/', { method: 'GET' });
  return Array.isArray(data) ? data : data?.results || [];
}

export async function getSubCities() {
  if (isMockMode()) {
    const seen = new Map();
    mockBusinesses.forEach((b) => {
      if (b.sub_city && !seen.has(b.sub_city)) {
        seen.set(b.sub_city, {
          id: seen.size + 1,
          name: b.sub_city,
          region: 1,
          region_name: b.region || b.city || 'Addis Ababa',
        });
      }
    });
    return Array.from(seen.values());
  }
  const data = await apiRequest('/api/businesses/sub-cities/', { method: 'GET' });
  return Array.isArray(data) ? data : data?.results || [];
}

/* Directory & Businesses */
export async function getPublicBusinesses({
  q = '',
  category = '',
  city = '',
  subCity = '',
  region = '',
  page = 1,
  pageSize = 20,
} = {}) {
  if (isMockMode()) {
    const term = q.trim().toLowerCase();
    const filtered = structuredClone(mockBusinesses)
      .map(normalizeBusiness)
      .filter((item) => {
        if (category && item.category !== category) return false;
        if (city && item.city !== city && item.sub_city !== city && item.region !== city) {
          return false;
        }
        if (subCity && item.sub_city !== subCity) return false;
        if (region && item.region !== region) return false;
        if (term) {
          const hay = [
            item.name,
            item.category,
            item.sub_city,
            item.city,
            item.region,
            item.address,
            item.description,
          ]
            .filter(Boolean)
            .join(' ')
            .toLowerCase();
          if (!hay.includes(term)) return false;
        }
        return true;
      });
    const start = (page - 1) * pageSize;
    return {
      count: filtered.length,
      page,
      pageSize,
      next: start + pageSize < filtered.length ? page + 1 : null,
      previous: page > 1 ? page - 1 : null,
      results: filtered.slice(start, start + pageSize),
    };
  }

  const query = buildQuery({
    q,
    category,
    city,
    sub_city: subCity,
    region,
    page,
    page_size: pageSize,
  });
  const data = await apiRequest(`/api/businesses/public/${query}`, {
    method: 'GET',
  });
  if (Array.isArray(data)) {
    return {
      count: data.length,
      page: 1,
      pageSize: data.length || pageSize,
      next: null,
      previous: null,
      results: data.map(normalizeBusiness),
    };
  }
  const results = Array.isArray(data?.results)
    ? data.results.map(normalizeBusiness)
    : [];
  return {
    count: Number(data?.count ?? results.length),
    page,
    pageSize,
    next: data?.next ?? null,
    previous: data?.previous ?? null,
    results,
  };
}

export async function getBusinesses() {
  if (isMockMode()) {
    return structuredClone(mockBusinesses).map(normalizeBusiness);
  }

  if (!getAuthHeaders().Authorization) {
    const pageData = await getPublicBusinesses({ page: 1, pageSize: 100 });
    return pageData.results;
  }

  try {
    const data = await apiRequest('/api/businesses/', { method: 'GET' });
    const list = Array.isArray(data) ? data : data?.results || [];
    return list.map(normalizeBusiness);
  } catch (err) {
    if (err?.status === 401 || err?.status === 403) {
      const pageData = await getPublicBusinesses({ page: 1, pageSize: 100 });
      return pageData.results;
    }
    throw err;
  }
}

export async function getBusinessById(id) {
  if (isMockMode()) {
    const match = mockBusinesses.find((item) => String(item.id) === String(id));
    if (!match) {
      throw new ApiError('Business not found', { status: 404 });
    }
    return normalizeBusiness(structuredClone(match));
  }

  if (getAuthHeaders().Authorization) {
    try {
      const data = await apiRequest(`/api/businesses/${id}/`, { method: 'GET' });
      return normalizeBusiness(data);
    } catch (err) {
      if (err?.status !== 401 && err?.status !== 403 && err?.status !== 404) {
        throw err;
      }
    }
  }

  const publicData = await apiRequest(`/api/businesses/public/${id}/`, {
    method: 'GET',
  });
  return normalizeBusiness(publicData);
}

export async function searchBusinesses({
  latitude = DEFAULT_CENTER.lat,
  longitude = DEFAULT_CENTER.lng,
  radiusKm = 50,
  category = '',
  limit = 100,
} = {}) {
  if (isMockMode()) {
    return structuredClone(mockBusinesses)
      .map(normalizeBusiness)
      .filter((item) =>
        category ? item.category.toLowerCase() === category.toLowerCase() : true
      );
  }

  const query = buildQuery({
    latitude,
    longitude,
    radius_km: radiusKm,
    category,
    limit,
  });
  const data = await apiRequest(`/api/search/${query}`, { method: 'GET' });
  const list = Array.isArray(data) ? data : data?.results || [];
  return list.map(normalizeBusiness);
}

export async function registerBusiness(businessData) {
  if (isMockMode()) {
    const [categories, subCities] = await Promise.all([
      getCategories(),
      getSubCities(),
    ]);
    const matchedCat = categories.find(
      (c) => String(c.id) === String(businessData.category) || c.name === businessData.category
    );
    const matchedSubCity = subCities.find(
      (s) => String(s.id) === String(businessData.sub_city) || s.name === businessData.sub_city
    );
    const created = normalizeBusiness({
      id: `bus-${String(mockBusinesses.length + 1).padStart(3, '0')}`,
      lat: DEFAULT_CENTER.lat,
      lng: DEFAULT_CENTER.lng,
      status: 'pending',
      created_at: new Date().toISOString().slice(0, 10),
      ...businessData,
      category: matchedCat?.name || businessData.category,
      sub_city: matchedSubCity?.name || businessData.sub_city,
      region: matchedSubCity?.region_name || 'Addis Ababa',
    });
    mockBusinesses = [created, ...mockBusinesses];
    return structuredClone(created);
  }

  const created = await apiRequest('/api/businesses/', {
    method: 'POST',
    body: businessData,
  });
  return normalizeBusiness(created);
}

export async function getListings() {
  if (isMockMode()) {
    return structuredClone(mockListings);
  }

  const data = await apiRequest('/api/businesses/', { method: 'GET' });
  const list = Array.isArray(data) ? data : data?.results || [];
  return list.map((raw) => {
    const normalized = normalizeBusiness(raw);
    return {
      id: normalized.id,
      businessId: normalized.id,
      businessName: normalized.name,
      title: raw.title || normalized.name,
      category: normalized.category,
      summary: raw.summary || normalized.description,
      hours: raw.hours || 'Mon-Sat 08:30 - 18:00',
      tags: Array.isArray(raw.tags) ? raw.tags : [],
      status: normalized.status,
      submittedDate: String(normalized.created_at).slice(0, 10),
    };
  });
}

export async function submitListing(listingData) {
  if (isMockMode()) {
    const matchedBusiness = mockBusinesses.find(
      (b) => String(b.id) === String(listingData.businessId)
    );
    const created = {
      id: `lst-${String(mockListings.length + 1).padStart(3, '0')}`,
      businessName: matchedBusiness?.name || 'Registered Business',
      category: matchedBusiness?.category || 'General',
      status: String(
        listingData.status || matchedBusiness?.status || 'pending'
      ).toLowerCase(),
      submittedDate: new Date().toISOString().slice(0, 10),
      ...listingData,
    };
    mockListings = [created, ...mockListings];
    return structuredClone(created);
  }

  const payload = {
    description: listingData.summary
      ? `${listingData.title} (${listingData.hours}) - ${listingData.summary}`
      : listingData.title,
  };

  const response = listingData.businessId
    ? await apiRequest(`/api/businesses/${listingData.businessId}/`, {
        method: 'PATCH',
        body: payload,
      })
    : await apiRequest('/api/businesses/', {
        method: 'POST',
        body: { name: listingData.title, ...payload },
      });

  const normalized = normalizeBusiness(response);
  return {
    id: normalized.id,
    businessId: normalized.id,
    businessName: normalized.name,
    title: listingData.title || normalized.name,
    category: normalized.category,
    summary: listingData.summary || normalized.description,
    hours: listingData.hours || '',
    tags: listingData.tags || [],
    status: normalized.status,
    submittedDate: String(normalized.created_at).slice(0, 10),
  };
}

export async function approveBusiness(businessId) {
  if (isMockMode()) {
    const target = mockBusinesses.find(
      (item) => String(item.id) === String(businessId)
    );
    if (!target) {
      throw new ApiError('Business not found.', {
        status: 404,
        details: { detail: 'Not found.' },
      });
    }
    target.status = 'approved';
    target.rejection_reason = '';
    return normalizeBusiness(target);
  }

  const data = await apiRequest(`/api/businesses/${businessId}/approve/`, {
    method: 'PATCH',
  });
  return normalizeBusiness(data);
}

export async function rejectBusiness(businessId, rejectionReason) {
  const reason = String(rejectionReason ?? '').trim();
  if (!reason) {
    throw new ApiError('Rejection reason is required.', {
      status: 400,
      details: { reason: ['Rejection reason is required.'] },
    });
  }

  if (isMockMode()) {
    const target = mockBusinesses.find(
      (item) => String(item.id) === String(businessId)
    );
    if (!target) {
      throw new ApiError('Business not found.', {
        status: 404,
        details: { detail: 'Not found.' },
      });
    }
    target.status = 'rejected';
    target.rejection_reason = reason;
    return normalizeBusiness(target);
  }

  const data = await apiRequest(`/api/businesses/${businessId}/reject/`, {
    method: 'PATCH',
    body: JSON.stringify({ reason }),
  });
  return normalizeBusiness(data);
}

function buildMockReport({
  groupBy = 'category,sub_city',
  category = '',
  subCity = '',
  region = '',
  status = '',
  startDate = '',
  endDate = '',
} = {}) {
  const filtered = mockBusinesses
    .map(normalizeBusiness)
    .filter((item) => {
      if (category && item.category !== category) return false;
      if (subCity && item.sub_city !== subCity) return false;
      if (region && item.region !== region) return false;
      if (status && item.status !== status.toLowerCase()) return false;
      if (startDate && item.created_at < startDate) return false;
      if (endDate && item.created_at > endDate) return false;
      return true;
    });

  const fields = groupBy
    .split(',')
    .map((f) => f.trim())
    .filter(Boolean);
  const grouped = new Map();

  for (const item of filtered) {
    const keyParts = fields.map((field) => item[field] || 'Unspecified');
    const key = keyParts.join('||');
    if (!grouped.has(key)) {
      const row = { count: 0 };
      fields.forEach((field, idx) => {
        row[field] = keyParts[idx];
      });
      grouped.set(key, row);
    }
    grouped.get(key).count += 1;
  }

  return {
    group_by: fields,
    filters: {
      ...(category ? { category } : {}),
      ...(subCity ? { sub_city: subCity } : {}),
      ...(region ? { region } : {}),
      ...(status ? { status } : {}),
    },
    total: filtered.length,
    rows: Array.from(grouped.values()).sort((a, b) => b.count - a.count),
    records: filtered,
  };
}

export async function getReportFilters() {
  if (isMockMode()) {
    const normalized = mockBusinesses.map(normalizeBusiness);
    const unique = (field) =>
      Array.from(new Set(normalized.map((b) => b[field]).filter(Boolean))).sort();
    return {
      category: unique('category'),
      sub_city: unique('sub_city'),
      region: unique('region'),
    };
  }

  return apiRequest('/reports/filters', { method: 'GET' });
}

export async function getReportSummary(params = {}) {
  const {
    groupBy = 'category,sub_city',
    category = '',
    subCity = '',
    region = '',
    status = '',
    startDate = '',
    endDate = '',
  } = params;

  if (isMockMode()) {
    return buildMockReport({
      groupBy,
      category,
      subCity,
      region,
      status,
      startDate,
      endDate,
    });
  }

  const query = buildQuery({
    group_by: groupBy,
    category,
    sub_city: subCity,
    region,
    status,
    start_date: startDate,
    end_date: endDate,
  });

  return apiRequest(`/reports/directory${query}`, { method: 'GET' });
}

export async function exportReport({
  fileType = 'xlsx',
  groupBy = 'category,sub_city',
  category = '',
  subCity = '',
  region = '',
  status = '',
  startDate = '',
  endDate = '',
} = {}) {
  if (isMockMode()) {
    const summary = buildMockReport({
      groupBy,
      category,
      subCity,
      region,
      status,
      startDate,
      endDate,
    });
    const content = JSON.stringify(summary, null, 2);
    const mime =
      fileType === 'pdf'
        ? 'application/pdf'
        : 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
    return {
      blob: new Blob([content], { type: mime }),
      filename: `directory_report.${fileType}`,
    };
  }

  const query = buildQuery({
    group_by: groupBy,
    category,
    sub_city: subCity,
    region,
    status,
    start_date: startDate,
    end_date: endDate,
    file_type: fileType,
  });

  const { blob, filename } = await apiRequest(
    `/reports/directory/export${query}`,
    {
      method: 'GET',
      responseType: 'blob',
    }
  );
  return {
    blob,
    filename: filename || `directory_report.${fileType}`,
  };
}
