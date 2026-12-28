import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { BusinessRegistrationForm } from '../src/components/map-listing/BusinessRegistrationForm.jsx';
import * as api from '../src/services/api.js';

const CATEGORIES = [
  { id: 1, name: 'Cafe & Coffee' },
  { id: 2, name: 'Technology' },
];

const SUB_CITIES = [
  { id: 10, name: 'Bole', region: 1, region_name: 'Addis Ababa' },
  { id: 11, name: 'Arada', region: 1, region_name: 'Addis Ababa' },
];

async function fillValidBusinessForm(user) {
  await user.type(screen.getByLabelText(/business name/i), 'Sheger Coffee House');
  await user.selectOptions(screen.getByLabelText(/category/i), '1');
  await user.type(screen.getByLabelText(/^address/i), 'Bole Medhanialem, Addis Ababa');
  await user.selectOptions(screen.getByLabelText(/area \/ sub-city/i), '10');
  await user.type(screen.getByLabelText(/phone number/i), '+251911234567');
  await user.type(screen.getByLabelText(/email address/i), 'hello@shegercoffee.et');
  await user.type(
    screen.getByLabelText(/description/i),
    'Freshly roasted Ethiopian coffee and pastries.'
  );
}

describe('BusinessRegistrationForm', () => {
  it('shows validation errors for required fields when submitted empty', async () => {
    const user = userEvent.setup({ delay: null });
    const registerSpy = vi.spyOn(api, 'registerBusiness');

    render(
      <BusinessRegistrationForm categories={CATEGORIES} subCities={SUB_CITIES} />
    );
    await user.click(screen.getByRole('button', { name: /register business/i }));

    expect(screen.getByText('Business name is required.')).toBeInTheDocument();
    expect(screen.getByText('Please select a category.')).toBeInTheDocument();
    expect(
      screen.getByText('Please select an area / sub-city.')
    ).toBeInTheDocument();
    expect(screen.getByText('Address is required.')).toBeInTheDocument();
    expect(screen.getByText('Phone number is required.')).toBeInTheDocument();
    expect(screen.getByText('Email address is required.')).toBeInTheDocument();
    expect(screen.getByText('Description is required.')).toBeInTheDocument();
    expect(registerSpy).not.toHaveBeenCalled();
  });

  it('validates email and phone format', async () => {
    const user = userEvent.setup({ delay: null });
    const registerSpy = vi.spyOn(api, 'registerBusiness');

    render(
      <BusinessRegistrationForm categories={CATEGORIES} subCities={SUB_CITIES} />
    );
    await user.type(screen.getByLabelText(/business name/i), 'Test Biz');
    await user.selectOptions(screen.getByLabelText(/category/i), '2');
    await user.type(screen.getByLabelText(/^address/i), 'Piazza, Addis Ababa');
    await user.selectOptions(screen.getByLabelText(/area \/ sub-city/i), '11');
    await user.type(screen.getByLabelText(/phone number/i), '12345');
    await user.type(screen.getByLabelText(/email address/i), 'invalid-email');
    await user.type(screen.getByLabelText(/description/i), 'Software services.');

    await user.click(screen.getByRole('button', { name: /register business/i }));

    expect(
      screen.getByText(
        'Enter a valid phone number (e.g. +251911234567 or 0911234567).'
      )
    ).toBeInTheDocument();
    expect(screen.getByText('Enter a valid email address.')).toBeInTheDocument();
    expect(registerSpy).not.toHaveBeenCalled();
  });

  it('loads backend lookups and submits numeric category and sub_city IDs', async () => {
    const user = userEvent.setup({ delay: null });
    vi.spyOn(api, 'getCategories').mockResolvedValue(CATEGORIES);
    vi.spyOn(api, 'getSubCities').mockResolvedValue(SUB_CITIES);

    let resolveRequest;
    const registerSpy = vi.spyOn(api, 'registerBusiness').mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveRequest = resolve;
        })
    );

    render(<BusinessRegistrationForm />);

    await waitFor(() => {
      expect(screen.getByRole('option', { name: 'Cafe & Coffee' })).toBeInTheDocument();
    });

    await fillValidBusinessForm(user);
    await user.click(screen.getByRole('button', { name: /register business/i }));

    const loadingButton = screen.getByRole('button', { name: /submitting/i });
    expect(loadingButton).toBeDisabled();
    expect(registerSpy).toHaveBeenCalledWith({
      name: 'Sheger Coffee House',
      category: 1,
      sub_city: 10,
      address: 'Bole Medhanialem, Addis Ababa',
      phone: '+251911234567',
      email: 'hello@shegercoffee.et',
      description: 'Freshly roasted Ethiopian coffee and pastries.',
    });

    resolveRequest({ id: '900', name: 'Sheger Coffee House' });

    await waitFor(() => {
      expect(screen.getByRole('status')).toHaveTextContent(
        'Business "Sheger Coffee House" registered successfully (ID: 900).'
      );
    });
    expect(screen.getByLabelText(/business name/i)).toHaveValue('');
  });

  it('shows error message when API call fails', async () => {
    const user = userEvent.setup({ delay: null });
    vi.spyOn(api, 'registerBusiness').mockRejectedValue(
      new Error('Server unavailable')
    );

    render(
      <BusinessRegistrationForm categories={CATEGORIES} subCities={SUB_CITIES} />
    );
    await fillValidBusinessForm(user);

    await user.click(screen.getByRole('button', { name: /register business/i }));

    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent('Server unavailable');
    });
  });
});
