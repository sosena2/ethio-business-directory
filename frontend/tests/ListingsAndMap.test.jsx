import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import { BusinessDetail } from '../src/pages/BusinessDetail.jsx';
import { ListingsPage } from '../src/pages/ListingsPage.jsx';
import * as api from '../src/services/api.js';

const MOCK_BUSINESSES = [
  {
    id: 'bus-001',
    name: 'Addis Coffee Roasters',
    category: 'Cafe & Coffee',
    sub_city: 'Bole',
    city: 'Addis Ababa',
    region: 'Addis Ababa',
    address: 'Cameroon St, Bole',
    lat: 8.9974,
    lng: 38.7869,
    phone: '+251911000101',
    email: 'bole@addiscoffee.example.et',
    status: 'approved',
    rating: null,
    reviewCount: null,
    description: 'Highland Arabica espresso bar.',
  },
  {
    id: 'bus-002',
    name: 'Blue Nile Pharmacy',
    category: 'Healthcare',
    sub_city: 'Arada',
    city: 'Addis Ababa',
    region: 'Addis Ababa',
    address: 'Piassa Road',
    lat: 9.0345,
    lng: 38.7528,
    phone: '+251911000103',
    email: 'care@bluenile.example.et',
    status: 'approved',
    rating: null,
    reviewCount: null,
    description: 'Community pharmacy and consultations.',
  },
];

describe('ListingsPage, Leaflet MapView, and BusinessDetail', () => {
  it('filters listings via nationwide public endpoint, shows empty state, and syncs map markers', async () => {
    const user = userEvent.setup({ delay: null });
    vi.spyOn(api, 'getCategories').mockResolvedValue([
      { id: 1, name: 'Cafe & Coffee' },
      { id: 2, name: 'Healthcare' },
    ]);
    vi.spyOn(api, 'getPublicBusinesses').mockImplementation(
      async ({ q = '', category = '' } = {}) => {
        const filtered = MOCK_BUSINESSES.filter((b) => {
          if (category && b.category !== category) return false;
          if (q && !b.name.toLowerCase().includes(q.toLowerCase())) return false;
          return true;
        });
        return {
          count: filtered.length,
          page: 1,
          pageSize: 20,
          next: null,
          previous: null,
          results: filtered,
        };
      }
    );

    render(
      <MemoryRouter initialEntries={['/listings']}>
        <Routes>
          <Route path="/listings" element={<ListingsPage />} />
        </Routes>
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText('Addis Coffee Roasters')).toBeInTheDocument();
    });
    expect(screen.getByText('Blue Nile Pharmacy')).toBeInTheDocument();
    expect(screen.getByTestId('leaflet-map')).toBeInTheDocument();
    await waitFor(() => {
      expect(document.querySelectorAll('.eth-map-pin').length).toBe(2);
    });

    await user.selectOptions(screen.getByLabelText(/filter by category/i), 'Healthcare');
    await waitFor(() => {
      expect(screen.queryByText('Addis Coffee Roasters')).not.toBeInTheDocument();
    });
    expect(screen.getByText('Blue Nile Pharmacy')).toBeInTheDocument();

    await user.type(screen.getByLabelText(/search businesses/i), 'nonexistent');
    await waitFor(() => {
      expect(screen.getByText('No matching businesses found')).toBeInTheDocument();
    });

    await user.click(screen.getByRole('button', { name: /clear all filters/i }));
    await waitFor(() => {
      expect(screen.getByText('Addis Coffee Roasters')).toBeInTheDocument();
    });

    await user.click(screen.getByText('Addis Coffee Roasters'));
    expect(document.querySelectorAll('.eth-pin-dot--selected').length).toBe(1);
  });

  it('renders BusinessDetail without invented ratings, plus contact modal and map', async () => {
    const user = userEvent.setup({ delay: null });
    vi.spyOn(api, 'getBusinessById').mockResolvedValue(MOCK_BUSINESSES[0]);

    render(
      <MemoryRouter initialEntries={['/business/bus-001']}>
        <Routes>
          <Route path="/business/:id" element={<BusinessDetail />} />
        </Routes>
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(
        screen.getByRole('heading', { name: 'Addis Coffee Roasters' })
      ).toBeInTheDocument();
    });

    expect(screen.queryByText(/reviews\)/i)).not.toBeInTheDocument();
    expect(screen.getAllByText('Cameroon St, Bole').length).toBeGreaterThan(0);
    expect(screen.getByTestId('leaflet-map')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /contact business/i }));
    expect(screen.getByRole('dialog')).toBeInTheDocument();

    await user.type(screen.getByLabelText(/message/i), 'Do you roast Yirgacheffe daily?');
    await user.click(screen.getByRole('button', { name: /send message/i }));
    expect(
      screen.getByText(/Your inquiry was prepared for Addis Coffee Roasters/i)
    ).toBeInTheDocument();
  });
});
