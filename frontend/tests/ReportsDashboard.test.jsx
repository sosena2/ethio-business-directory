import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import { AuthProvider } from '../src/context/AuthContext.jsx';
import { Reports } from '../src/pages/Reports.jsx';
import * as api from '../src/services/api.js';

const MOCK_ROWS = [
  { category: 'Cafe & Coffee', sub_city: 'Bole', region: 'Addis Ababa', count: 4 },
  { category: 'Technology', sub_city: 'Arada', region: 'Addis Ababa', count: 3 },
  { category: 'Healthcare', sub_city: 'Yeka', region: 'Addis Ababa', count: 2 },
  { category: 'Food & Grocery', sub_city: 'Kirkos', region: 'Addis Ababa', count: 5 },
  { category: 'Hospitality', sub_city: 'Hawassa Tabor', region: 'Sidama', count: 2 },
  { category: 'Retail & Crafts', sub_city: 'Gullele', region: 'Addis Ababa', count: 1 },
];

const PENDING_BUSINESSES = [
  {
    id: 10,
    name: 'Abeba Specialty Coffee',
    category: 'Cafe & Coffee',
    sub_city: 'Bole',
    owner_email: 'abeba@example.et',
    status: 'pending',
    rejection_reason: '',
  },
  {
    id: 11,
    name: 'Dawit Cloud Systems',
    category: 'Technology',
    sub_city: 'Arada',
    owner_email: 'dawit@example.et',
    status: 'pending',
    rejection_reason: '',
  },
];

function renderDashboardAs(userProfile) {
  window.localStorage.setItem('access_token', 'test-token');
  vi.spyOn(api, 'getCurrentUser').mockResolvedValue(userProfile);

  return render(
    <MemoryRouter>
      <AuthProvider>
        <Reports />
      </AuthProvider>
    </MemoryRouter>
  );
}

describe('Reports & Role-Based Dashboard', () => {
  it('gives admin full access to charts, paginated table, filters, and empty state', async () => {
    const user = userEvent.setup({ delay: null });
    vi.spyOn(api, 'getReportFilters').mockResolvedValue({
      category: ['Cafe & Coffee', 'Healthcare', 'Technology'],
      sub_city: ['Arada', 'Bole', 'Yeka'],
      region: ['Addis Ababa', 'Sidama'],
    });
    vi.spyOn(api, 'getBusinesses').mockResolvedValue(PENDING_BUSINESSES);

    const summarySpy = vi
      .spyOn(api, 'getReportSummary')
      .mockResolvedValueOnce({
        group_by: ['category', 'sub_city'],
        filters: {},
        total: 17,
        rows: MOCK_ROWS,
      })
      .mockResolvedValueOnce({
        group_by: ['category', 'sub_city'],
        filters: { category: 'Healthcare' },
        total: 0,
        rows: [],
      });

    renderDashboardAs({
      id: 1,
      username: 'admin',
      email: 'admin@example.et',
      role: 'admin',
    });

    await waitFor(() => {
      expect(screen.getByText('Businesses by Category')).toBeInTheDocument();
    });
    expect(screen.getByText('Businesses by Area')).toBeInTheDocument();
    expect(screen.getByText('Page 1 of 2')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /next/i }));
    expect(screen.getByText('Page 2 of 2')).toBeInTheDocument();
    expect(
      within(screen.getByRole('table', { name: '' })).getByText('Gullele')
    ).toBeInTheDocument();

    await user.selectOptions(screen.getByLabelText(/^category/i), 'Healthcare');
    await waitFor(() => {
      expect(
        screen.getByText('No report data matches your filters')
      ).toBeInTheDocument();
    });
    expect(summarySpy).toHaveBeenLastCalledWith(
      expect.objectContaining({ category: 'Healthcare' })
    );
  });

  it('allows admin to download PDF/Excel and approve or reject pending business listings', async () => {
    const user = userEvent.setup({ delay: null });
    vi.spyOn(api, 'getReportFilters').mockResolvedValue({
      category: ['Cafe & Coffee'],
      sub_city: ['Bole'],
      region: ['Addis Ababa'],
    });
    vi.spyOn(api, 'getReportSummary').mockResolvedValue({
      group_by: ['category', 'sub_city'],
      filters: {},
      total: 4,
      rows: [MOCK_ROWS[0]],
    });
    vi.spyOn(api, 'getBusinesses').mockResolvedValue(PENDING_BUSINESSES);

    const approveSpy = vi.spyOn(api, 'approveBusiness').mockResolvedValue({
      ...PENDING_BUSINESSES[0],
      status: 'approved',
      rejection_reason: '',
    });
    const rejectSpy = vi.spyOn(api, 'rejectBusiness').mockResolvedValue({
      ...PENDING_BUSINESSES[1],
      status: 'rejected',
      rejection_reason: 'Missing street number',
    });

    let resolvePdf;
    const exportSpy = vi
      .spyOn(api, 'exportReport')
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            resolvePdf = resolve;
          })
      )
      .mockRejectedValueOnce(new Error('Report service unavailable'));

    renderDashboardAs({
      id: 1,
      username: 'admin',
      email: 'admin@example.et',
      role: 'admin',
    });

    await waitFor(() => {
      expect(screen.getByText('Aggregated Report Results')).toBeInTheDocument();
    });

    expect(screen.getByText('Business Listing Approvals')).toBeInTheDocument();

    // Pending businesses table & Approve/Reject buttons
    const bizTable = screen.getByRole('table', {
      name: 'Business approvals table',
    });
    expect(
      within(bizTable).getByText('Abeba Specialty Coffee')
    ).toBeInTheDocument();
    expect(
      within(bizTable).getByText('Dawit Cloud Systems')
    ).toBeInTheDocument();

    const approveButtons = within(bizTable).getAllByRole('button', {
      name: /approve/i,
    });
    await user.click(approveButtons[0]);
    await waitFor(() => {
      expect(approveSpy).toHaveBeenCalledWith(10);
      expect(
        screen.getByText('Business "Abeba Specialty Coffee" has been approved.')
      ).toBeInTheDocument();
    });
    expect(
      within(bizTable).queryByText('Abeba Specialty Coffee')
    ).not.toBeInTheDocument();

    const rejectButtons = within(bizTable).getAllByRole('button', {
      name: /reject/i,
    });
    await user.click(rejectButtons[0]);

    const reasonInput = screen.getByLabelText(/rejection reason/i);
    await user.click(screen.getByRole('button', { name: /confirm rejection/i }));
    expect(
      screen.getByText('Please provide a reason for rejecting this business.')
    ).toBeInTheDocument();

    await user.type(reasonInput, 'Missing street number');
    await user.click(screen.getByRole('button', { name: /confirm rejection/i }));
    await waitFor(() => {
      expect(rejectSpy).toHaveBeenCalledWith(11, 'Missing street number');
      expect(
        screen.getByText('Business "Dawit Cloud Systems" has been rejected.')
      ).toBeInTheDocument();
    });

    // PDF & Excel export
    await user.click(screen.getByRole('button', { name: /download pdf/i }));
    expect(screen.getByRole('button', { name: /submitting/i })).toBeDisabled();

    resolvePdf({
      blob: new Blob(['pdf'], { type: 'application/pdf' }),
      filename: 'directory_report.pdf',
    });

    await waitFor(() => {
      expect(screen.getByText(/Downloaded PDF report/i)).toBeInTheDocument();
    });

    await user.click(screen.getByRole('button', { name: /download excel/i }));
    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent(
        'Report service unavailable'
      );
    });
    expect(exportSpy).toHaveBeenCalledTimes(2);
  });

  it('lets regular users access their own dashboard without graphs, downloads, or business approvals', async () => {
    const getSummarySpy = vi.spyOn(api, 'getReportSummary');
    vi.spyOn(api, 'getBusinesses').mockResolvedValue([
      {
        id: 'bus-50',
        name: 'Member Roastery',
        category: 'Cafe & Coffee',
        sub_city: 'Bole',
        address: 'Bole Rd',
        status: 'pending',
      },
    ]);

    renderDashboardAs({
      id: 2,
      username: 'regular_owner',
      email: 'owner@example.et',
      role: 'member',
    });

    await waitFor(() => {
      expect(
        screen.getByRole('heading', { name: 'My Dashboard' })
      ).toBeInTheDocument();
    });

    expect(screen.getByText('Member Roastery')).toBeInTheDocument();
    expect(
      screen.queryByText('Administrator access required')
    ).not.toBeInTheDocument();
    expect(screen.queryByText('Businesses by Category')).not.toBeInTheDocument();
    expect(screen.queryByText('Businesses by Area')).not.toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: /download pdf/i })
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: /download excel/i })
    ).not.toBeInTheDocument();
    expect(
      screen.queryByText('Business Listing Approvals')
    ).not.toBeInTheDocument();
    expect(getSummarySpy).not.toHaveBeenCalled();
  });
});
