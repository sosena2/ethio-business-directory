import { describe, expect, it, vi } from 'vitest';
import {
  ApiError,
  approveBusiness,
  approveUser,
  exportReport,
  getBusinesses,
  getCategories,
  getPublicBusinesses,
  getReportSummary,
  getSubCities,
  getUsers,
  isMockMode,
  loginUser,
  normalizeBusiness,
  registerBusiness,
  rejectBusiness,
  rejectUser,
  resetMockStore,
  searchBusinesses,
  submitListing,
} from '../src/services/api.js';

describe('API client (services/api.js)', () => {
  it('uses nationwide paginated public endpoint through Vite proxy when signed out', async () => {
    vi.stubEnv('VITE_API_BASE_URL', '/');
    vi.stubEnv('VITE_USE_MOCKS', 'false');
    window.localStorage.removeItem('access_token');
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ count: 0, results: [] }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      })
    );
    vi.stubGlobal('fetch', fetchMock);

    await getBusinesses();

    expect(fetchMock).toHaveBeenCalledWith(
      '/api/businesses/public/?page=1&page_size=100',
      expect.objectContaining({ method: 'GET' })
    );
  });

  it('does not invent ratings or review counts when normalizing backend records', () => {
    const normalized = normalizeBusiness({
      id: 9,
      name: 'Bole Bookstore',
      category_name: 'Books',
      sub_city_name: 'Bole',
    });
    expect(normalized.rating).toBeNull();
    expect(normalized.reviewCount).toBeNull();
  });

  it('fetches businesses, categories, and sub-cities from VITE_API_BASE_URL', async () => {
    vi.stubEnv('VITE_API_BASE_URL', 'https://api.example.test/');
    vi.stubEnv('VITE_USE_MOCKS', 'false');
    window.localStorage.setItem('access_token', 'test-token');

    const payload = [
      {
        id: 42,
        name: 'Selam Bakery',
        category_name: 'Food & Grocery',
        sub_city_name: 'Bole',
        address: 'Bole Rd',
        phone: '+251911000222',
        location: { type: 'Point', coordinates: [38.7869, 8.9974] },
        status: 'approved',
      },
    ];
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(JSON.stringify(payload), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        })
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify([{ id: 1, name: 'Cafe' }]), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        })
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify([{ id: 2, name: 'Bole', region_name: 'Addis Ababa' }]),
          {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          }
        )
      );
    vi.stubGlobal('fetch', fetchMock);

    const result = await getBusinesses();
    expect(result[0]).toMatchObject({
      id: '42',
      name: 'Selam Bakery',
      category: 'Food & Grocery',
      sub_city: 'Bole',
      lat: 8.9974,
      lng: 38.7869,
      status: 'approved',
    });

    expect(await getCategories()).toEqual([{ id: 1, name: 'Cafe' }]);
    expect(await getSubCities()).toEqual([
      { id: 2, name: 'Bole', region_name: 'Addis Ababa' },
    ]);
  });

  it('normalizes paginated nationwide public business search results', async () => {
    vi.stubEnv('VITE_API_BASE_URL', 'https://api.example.test');
    vi.stubEnv('VITE_USE_MOCKS', 'false');

    const fetchMock = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          count: 1,
          next: null,
          previous: null,
          results: [
            {
              id: 77,
              name: 'Hawassa Lakeside Hotel',
              category_name: 'Hospitality',
              sub_city_name: 'Tabor',
              region_name: 'Sidama',
              address: 'Lakeview Blvd',
              latitude: 7.05,
              longitude: 38.48,
              status: 'approved',
            },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      )
    );
    vi.stubGlobal('fetch', fetchMock);

    const pageData = await getPublicBusinesses({ city: 'Hawassa', page: 1 });
    expect(pageData.count).toBe(1);
    expect(pageData.results[0].name).toBe('Hawassa Lakeside Hotel');
    expect(fetchMock).toHaveBeenCalledWith(
      'https://api.example.test/api/businesses/public/?city=Hawassa&page=1&page_size=20',
      expect.any(Object)
    );
  });

  it('normalizes GeoJSON Point coordinates from spatial search endpoint', async () => {
    vi.stubEnv('VITE_API_BASE_URL', 'https://api.example.test');
    vi.stubEnv('VITE_USE_MOCKS', 'false');

    const fetchMock = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify([
          {
            id: 7,
            name: 'Piassa Pharmacy',
            category_name: 'Healthcare',
            sub_city_name: 'Arada',
            address: 'Churchill Ave',
            phone: '+251911000333',
            location: { type: 'Point', coordinates: [38.7501, 9.0331] },
            distance_km: 1.4,
          },
        ]),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      )
    );
    vi.stubGlobal('fetch', fetchMock);

    const results = await searchBusinesses({
      latitude: 9.03,
      longitude: 38.75,
      radiusKm: 10,
      category: 'Healthcare',
    });

    expect(results[0].lat).toBe(9.0331);
    expect(results[0].lng).toBe(38.7501);
    expect(results[0].distanceKm).toBe(1.4);
    expect(fetchMock).toHaveBeenCalledWith(
      'https://api.example.test/api/search/?latitude=9.03&longitude=38.75&radius_km=10&category=Healthcare&limit=100',
      expect.any(Object)
    );
  });

  it('authenticates via JWT token endpoint and fetches current user', async () => {
    vi.stubEnv('VITE_API_BASE_URL', 'https://api.example.test');
    vi.stubEnv('VITE_USE_MOCKS', 'false');

    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ access: 'jwt-1', refresh: 'ref-1' }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        })
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({ id: 5, username: 'owner1', email: 'o@et', role: 'member' }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        )
      );
    vi.stubGlobal('fetch', fetchMock);

    const user = await loginUser({ username: 'owner1', password: 'secret' });
    expect(user.username).toBe('owner1');
    expect(window.localStorage.getItem('access_token')).toBe('jwt-1');
  });

  it('posts JSON payload when registering a business', async () => {
    vi.stubEnv('VITE_API_BASE_URL', 'https://api.example.test');
    vi.stubEnv('VITE_USE_MOCKS', 'false');

    const created = { id: 101, name: 'Addis Roasters', status: 'pending' };
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify(created), {
        status: 201,
        headers: { 'Content-Type': 'application/json' },
      })
    );
    vi.stubGlobal('fetch', fetchMock);

    const input = {
      name: 'Addis Roasters',
      category: 1,
      sub_city: 2,
      address: 'Bole, Addis Ababa',
      phone: '+251911223344',
      email: 'info@addisroasters.et',
      description: 'Specialty coffee roaster.',
    };

    const result = await registerBusiness(input);

    expect(result.id).toBe('101');
    expect(result.name).toBe('Addis Roasters');
  });

  it('throws ApiError with server message on HTTP error response', async () => {
    vi.stubEnv('VITE_USE_MOCKS', 'false');

    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ detail: 'Duplicate business email' }), {
        status: 409,
        headers: { 'Content-Type': 'application/json' },
      })
    );
    vi.stubGlobal('fetch', fetchMock);

    await expect(registerBusiness({ name: 'Test' })).rejects.toMatchObject({
      name: 'ApiError',
      status: 409,
      message: 'Duplicate business email',
    });
  });

  it('throws ApiError when fetch rejects due to network failure', async () => {
    vi.stubEnv('VITE_USE_MOCKS', 'false');

    const fetchMock = vi.fn().mockRejectedValue(new TypeError('Failed to fetch'));
    vi.stubGlobal('fetch', fetchMock);

    await expect(submitListing({ businessId: 'bus-001' })).rejects.toBeInstanceOf(
      ApiError
    );
  });

  it('calls report-service summary and export endpoints', async () => {
    vi.stubEnv('VITE_API_BASE_URL', 'https://api.example.test');
    vi.stubEnv('VITE_USE_MOCKS', 'false');

    const summaryPayload = {
      group_by: ['category', 'sub_city'],
      filters: { category: 'Healthcare' },
      total: 2,
      rows: [{ category: 'Healthcare', sub_city: 'Arada', count: 2 }],
    };

    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(JSON.stringify(summaryPayload), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        })
      )
      .mockResolvedValueOnce(
        new Response('PDF_BYTES', {
          status: 200,
          headers: {
            'Content-Type': 'application/pdf',
            'Content-Disposition': 'attachment; filename="directory_report.pdf"',
          },
        })
      );
    vi.stubGlobal('fetch', fetchMock);

    const summary = await getReportSummary({ category: 'Healthcare' });
    expect(summary.total).toBe(2);

    const exported = await exportReport({ fileType: 'pdf', category: 'Healthcare' });
    expect(exported.filename).toBe('directory_report.pdf');
    expect(exported.blob.type).toBe('application/pdf');
    expect(exported.blob.size).toBeGreaterThan(0);
  });

  it('uses mock fixtures when VITE_USE_MOCKS is true', async () => {
    vi.stubEnv('VITE_USE_MOCKS', 'true');
    resetMockStore();

    const businesses = await getBusinesses();
    expect(businesses.length).toBeGreaterThan(0);
    expect(businesses[0].rating).toBeNull();

    const created = await registerBusiness({
      name: 'Entoto Crafts',
      category: '1',
      sub_city: '1',
      address: 'Entoto Rd, Addis Ababa',
      phone: '+251911000111',
      email: 'hello@entotocrafts.et',
      description: 'Handmade pottery and woven baskets.',
    });

    expect(created.status).toBe('pending');
    const updated = await getBusinesses();
    expect(updated[0].name).toBe('Entoto Crafts');

    const pendingUsers = await getUsers({ status: 'pending' });
    expect(pendingUsers.length).toBeGreaterThan(0);
    const approvedUser = await approveUser(pendingUsers[0].id);
    expect(approvedUser.status).toBe('approved');
    const rejectedUser = await rejectUser(pendingUsers[1].id);
    expect(rejectedUser.status).toBe('rejected');

    const approvedBiz = await approveBusiness(created.id);
    expect(approvedBiz.status).toBe('approved');
    const rejectedBiz = await rejectBusiness(created.id, 'Duplicate address');
    expect(rejectedBiz.status).toBe('rejected');
    expect(rejectedBiz.rejection_reason).toBe('Duplicate address');
  });

  it('calls backend business approve and reject endpoints with reason payload', async () => {
    vi.stubEnv('VITE_API_BASE_URL', 'https://api.example.test');
    vi.stubEnv('VITE_USE_MOCKS', 'false');
    window.localStorage.setItem('access_token', 'admin-jwt');

    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            id: 42,
            name: 'Zema Studio',
            category_name: 'Technology',
            sub_city_name: 'Bole',
            owner_email: 'owner@zema.et',
            status: 'approved',
            rejection_reason: '',
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        )
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            id: 43,
            name: 'Sheba Roasters',
            category_name: 'Cafe & Coffee',
            sub_city_name: 'Arada',
            owner_email: 'owner@sheba.et',
            status: 'rejected',
            rejection_reason: 'Incomplete street address',
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        )
      );
    vi.stubGlobal('fetch', fetchMock);

    const approved = await approveBusiness(42);
    expect(approved.status).toBe('approved');
    expect(fetchMock).toHaveBeenNthCalledWith(
      1,
      'https://api.example.test/api/businesses/42/approve/',
      expect.objectContaining({
        method: 'PATCH',
        headers: expect.objectContaining({
          Authorization: 'Bearer admin-jwt',
        }),
      })
    );

    const rejected = await rejectBusiness(43, '  Incomplete street address  ');
    expect(rejected.status).toBe('rejected');
    expect(rejected.rejection_reason).toBe('Incomplete street address');
    expect(fetchMock).toHaveBeenNthCalledWith(
      2,
      'https://api.example.test/api/businesses/43/reject/',
      expect.objectContaining({
        method: 'PATCH',
        body: JSON.stringify({ reason: 'Incomplete street address' }),
        headers: expect.objectContaining({
          Authorization: 'Bearer admin-jwt',
        }),
      })
    );

    await expect(rejectBusiness(43, '   ')).rejects.toMatchObject({
      name: 'ApiError',
      status: 400,
    });
  });

  it('treats VITE_API_URL as configured API URL in isMockMode()', () => {
    vi.stubEnv('MODE', 'production');
    vi.stubEnv('VITE_USE_MOCKS', '');
    vi.stubEnv('VITE_API_BASE_URL', '');
    vi.stubEnv('VITE_API_URL', 'https://api.example.test');
    expect(isMockMode()).toBe(false);

    vi.stubEnv('VITE_API_URL', '');
    expect(isMockMode()).toBe(true);
  });
});
