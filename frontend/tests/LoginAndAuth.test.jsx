import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import App from '../src/App.jsx';
import { resetMockStore } from '../src/services/api.js';

describe('Authentication and role-based dashboard access', () => {
  it('redirects unauthenticated users to /login and lets regular users view their dashboard without graphs or downloads', async () => {
    vi.stubEnv('VITE_USE_MOCKS', 'true');
    resetMockStore();
    window.localStorage.clear();
    const user = userEvent.setup({ delay: null });

    render(
      <MemoryRouter initialEntries={['/register']}>
        <App />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(
        screen.getByRole('heading', { name: 'Sign In' })
      ).toBeInTheDocument();
    });

    await user.type(screen.getByLabelText(/username/i), 'owner1');
    await user.type(screen.getByLabelText(/password/i), 'secret123');
    await user.click(screen.getByRole('button', { name: 'Sign In' }));

    await waitFor(() => {
      expect(
        screen.getByRole('heading', { name: 'Business Registration' })
      ).toBeInTheDocument();
    });

    // Regular member opens Dashboard without access-denied error, but cannot see charts or exports
    await user.click(screen.getByRole('link', { name: 'Dashboard' }));
    await waitFor(() => {
      expect(
        screen.getByRole('heading', { name: 'My Dashboard' })
      ).toBeInTheDocument();
    });
    expect(
      screen.queryByText(/Administrator access required/i)
    ).not.toBeInTheDocument();
    expect(screen.queryByText('Businesses by Category')).not.toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: /download pdf/i })
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: /download excel/i })
    ).not.toBeInTheDocument();
  });

  it('hides Verify OTP on sign-in and shows email OTP verification after registration', async () => {
    vi.stubEnv('VITE_USE_MOCKS', 'true');
    resetMockStore();
    window.localStorage.clear();
    const user = userEvent.setup({ delay: null });

    render(
      <MemoryRouter initialEntries={['/login']}>
        <App />
      </MemoryRouter>
    );

    expect(
      screen.queryByRole('navigation', { name: /primary navigation/i })
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole('link', { name: /ethiopian directory/i })
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole('link', { name: /register business/i })
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole('contentinfo')
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole('tab', { name: /verify otp/i })
    ).not.toBeInTheDocument();

    expect(
      screen.getByRole('link', { name: /ethiopian business registry/i })
    ).toBeInTheDocument();
    expect(
      screen.queryByRole('tablist')
    ).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /create account/i }));
    expect(
      screen.queryByRole('navigation', { name: /primary navigation/i })
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole('link', { name: /ethiopian directory/i })
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole('link', { name: /register business/i })
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole('contentinfo')
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole('tab', { name: /verify otp/i })
    ).not.toBeInTheDocument();
    await user.type(screen.getByLabelText(/username/i), 'abeba');
    await user.type(screen.getByLabelText(/email address/i), 'abeba@example.et');
    await user.type(screen.getByLabelText(/password/i), 'strongpass123');
    await user.click(screen.getByRole('button', { name: /create account/i }));

    await waitFor(() => {
      expect(
        screen.getByRole('heading', { name: 'Verify Your Email' })
      ).toBeInTheDocument();
    });

    await user.type(screen.getByLabelText(/verification code/i), '123456');
    await user.click(screen.getByRole('button', { name: /verify email/i }));

    await waitFor(() => {
      expect(
        screen.getByText(/Email verified successfully/i)
      ).toBeInTheDocument();
    });
  });
});
