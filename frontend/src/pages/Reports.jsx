import { useEffect, useMemo, useState } from 'react';
import {
  Building2,
  CheckCircle2,
  FileSpreadsheet,
  FileText,
  RotateCcw,
  XCircle,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { ReportCharts, ReportTable } from '../components/report-dashboard/index.js';
import {
  Alert,
  Button,
  Card,
  EmptyState,
  ErrorState,
  Input,
  LoadingState,
  StatusBadge,
} from '../components/shared/index.js';
import { useAuth } from '../context/AuthContext.jsx';
import {
  approveBusiness,
  exportReport,
  getBusinesses,
  getReportFilters,
  getReportSummary,
  rejectBusiness,
} from '../services/api.js';

function aggregateByField(rows, field) {
  const totals = new Map();
  for (const row of rows) {
    const key = row[field] || 'Unspecified';
    totals.set(key, (totals.get(key) || 0) + Number(row.count || 0));
  }
  return Array.from(totals.entries())
    .map(([name, count]) => ({ name, count }))
    .sort((a, b) => b.count - a.count);
}

function triggerFileDownload(blob, filename) {
  if (typeof URL?.createObjectURL !== 'function') {
    return;
  }
  const objectUrl = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = objectUrl;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(objectUrl);
}

function MemberDashboard({ user }) {
  const [businesses, setBusinesses] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState('');

  async function loadMyBusinesses() {
    setIsLoading(true);
    setError('');
    try {
      const data = await getBusinesses();
      setBusinesses(Array.isArray(data) ? data : []);
    } catch (err) {
      setError(err?.message || 'Unable to load your registered businesses.');
    } finally {
      setIsLoading(false);
    }
  }

  useEffect(() => {
    loadMyBusinesses();
  }, []);

  const counts = useMemo(
    () => ({
      total: businesses.length,
      approved: businesses.filter((b) => b.status === 'approved').length,
      pending: businesses.filter((b) => b.status === 'pending').length,
      rejected: businesses.filter((b) => b.status === 'rejected').length,
    }),
    [businesses]
  );

  return (
    <div className="stack-lg">
      <header className="page-header">
        <div>
          <h1>My Dashboard</h1>
          <p>
            Signed in as <strong>{user?.username || 'Member'}</strong> (
            {user?.email || 'Registered Account'}). Track your business registrations
            and approval statuses.
          </p>
        </div>

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.6rem' }}>
          <Link to="/register">
            <Button size="sm">Register Business</Button>
          </Link>
          <Link to="/submissions">
            <Button variant="secondary" size="sm">
              Submit Listing
            </Button>
          </Link>
        </div>
      </header>

      <section className="stats-grid" aria-label="My business summary">
        <div className="stat-card">
          <span className="stat-label">My Businesses</span>
          <span className="stat-value">{counts.total}</span>
          <span className="stat-hint">Registered under your account</span>
        </div>
        <div className="stat-card">
          <span className="stat-label">Approved</span>
          <span className="stat-value">{counts.approved}</span>
          <span className="stat-hint">Live in public search</span>
        </div>
        <div className="stat-card">
          <span className="stat-label">Pending Review</span>
          <span className="stat-value">{counts.pending}</span>
          <span className="stat-hint">Awaiting moderation</span>
        </div>
        <div className="stat-card">
          <span className="stat-label">Rejected</span>
          <span className="stat-value">{counts.rejected}</span>
          <span className="stat-hint">Requires updates before resubmission</span>
        </div>
      </section>

      {isLoading && <LoadingState label="Loading your businesses..." count={2} />}

      {!isLoading && error && (
        <ErrorState
          title="Could not load your businesses"
          description={error}
          onRetry={loadMyBusinesses}
        />
      )}

      {!isLoading && !error && businesses.length === 0 && (
        <EmptyState
          title="You have not registered any businesses yet"
          description="Register a business to track its moderation status from your dashboard."
          actionLabel="Register Business"
        />
      )}

      {!isLoading && !error && businesses.length > 0 && (
        <Card
          padding="lg"
          title="My Registered Businesses"
          subtitle="Review current status and contact details for your directory entries."
        >
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Business</th>
                  <th>Category</th>
                  <th>Area</th>
                  <th>Status</th>
                  <th>Notes</th>
                </tr>
              </thead>
              <tbody>
                {businesses.map((business) => (
                  <tr key={business.id}>
                    <td>
                      <Link
                        to={`/business/${business.id}`}
                        style={{ fontWeight: 600, color: '#078930' }}
                      >
                        {business.name}
                      </Link>
                    </td>
                    <td>{business.category}</td>
                    <td>{business.sub_city || business.city}</td>
                    <td>
                      <StatusBadge status={business.status} />
                    </td>
                    <td>{business.rejection_reason || business.address || '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}
    </div>
  );
}

function AdminDashboard() {
  const [filterOptions, setFilterOptions] = useState({
    category: [],
    sub_city: [],
    region: [],
  });
  const [filters, setFilters] = useState({
    category: '',
    subCity: '',
    status: '',
    startDate: '',
    endDate: '',
  });

  const [report, setReport] = useState(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState('');

  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(5);

  const [exportingType, setExportingType] = useState(null);
  const [exportStatus, setExportStatus] = useState({ type: null, message: '' });

  const [businesses, setBusinesses] = useState([]);
  const [businessFilter, setBusinessFilter] = useState('pending');
  const [isLoadingBusinesses, setIsLoadingBusinesses] = useState(true);
  const [businessesError, setBusinessesError] = useState('');
  const [actingBusinessId, setActingBusinessId] = useState(null);
  const [businessActionStatus, setBusinessActionStatus] = useState({
    type: null,
    message: '',
  });
  const [rejectingBusiness, setRejectingBusiness] = useState(null);
  const [rejectionReason, setRejectionReason] = useState('');
  const [rejectionError, setRejectionError] = useState('');

  async function loadFilters() {
    try {
      const data = await getReportFilters();
      setFilterOptions({
        category: data?.category || [],
        sub_city: data?.sub_city || [],
        region: data?.region || [],
      });
    } catch {
      // Dropdown options remain optional if filter endpoint is restricted.
    }
  }

  async function loadReport(activeFilters = filters) {
    setIsLoading(true);
    setError('');
    try {
      const data = await getReportSummary({
        groupBy: 'category,sub_city',
        category: activeFilters.category,
        subCity: activeFilters.subCity,
        status: activeFilters.status,
        startDate: activeFilters.startDate,
        endDate: activeFilters.endDate,
      });
      setReport(data);
      setPage(1);
    } catch (err) {
      setError(err?.message || 'Unable to load directory analytics report.');
    } finally {
      setIsLoading(false);
    }
  }

  async function loadBusinesses() {
    setIsLoadingBusinesses(true);
    setBusinessesError('');
    try {
      const data = await getBusinesses();
      setBusinesses(Array.isArray(data) ? data : []);
    } catch (err) {
      setBusinessesError(
        err?.message || 'Unable to load business listings.'
      );
    } finally {
      setIsLoadingBusinesses(false);
    }
  }

  useEffect(() => {
    loadFilters();
    loadBusinesses();
  }, []);

  useEffect(() => {
    loadReport(filters);
  }, [
    filters.category,
    filters.subCity,
    filters.status,
    filters.startDate,
    filters.endDate,
  ]);

  const filteredBusinesses = useMemo(() => {
    if (!businessFilter) {
      return businesses;
    }
    return businesses.filter(
      (item) => String(item.status || 'pending').toLowerCase() === businessFilter
    );
  }, [businesses, businessFilter]);

  const rows = report?.rows || [];
  const totalBusinesses = report?.total ?? 0;

  const byCategory = useMemo(() => aggregateByField(rows, 'category'), [rows]);
  const byArea = useMemo(() => aggregateByField(rows, 'sub_city'), [rows]);

  const hasFilters = Boolean(
    filters.category ||
      filters.subCity ||
      filters.status ||
      filters.startDate ||
      filters.endDate
  );

  function updateFilter(name, value) {
    setFilters((prev) => ({ ...prev, [name]: value }));
  }

  function resetFilters() {
    setFilters({
      category: '',
      subCity: '',
      status: '',
      startDate: '',
      endDate: '',
    });
  }

  async function handleExport(fileType) {
    setExportStatus({ type: null, message: '' });
    setExportingType(fileType);
    try {
      const { blob, filename } = await exportReport({
        fileType,
        groupBy: 'category,sub_city',
        category: filters.category,
        subCity: filters.subCity,
        status: filters.status,
        startDate: filters.startDate,
        endDate: filters.endDate,
      });
      triggerFileDownload(blob, filename);
      setExportStatus({
        type: 'success',
        message: `Downloaded ${fileType.toUpperCase()} report (${filename}).`,
      });
    } catch (err) {
      setExportStatus({
        type: 'error',
        message:
          err?.message || `Failed to export ${fileType.toUpperCase()} report.`,
      });
    } finally {
      setExportingType(null);
    }
  }

  async function handleApproveBusiness(targetBusiness) {
    setBusinessActionStatus({ type: null, message: '' });
    setActingBusinessId(targetBusiness.id);
    try {
      const updated = await approveBusiness(targetBusiness.id);
      setBusinesses((prev) =>
        prev.map((item) =>
          String(item.id) === String(updated.id) ? updated : item
        )
      );
      if (String(rejectingBusiness?.id) === String(targetBusiness.id)) {
        setRejectingBusiness(null);
        setRejectionReason('');
        setRejectionError('');
      }
      setBusinessActionStatus({
        type: 'success',
        message: `Business "${updated.name}" has been approved.`,
      });
    } catch (err) {
      setBusinessActionStatus({
        type: 'error',
        message:
          err?.message ||
          `Failed to approve business "${targetBusiness.name}".`,
      });
    } finally {
      setActingBusinessId(null);
    }
  }

  function startRejectBusiness(targetBusiness) {
    setRejectingBusiness(targetBusiness);
    setRejectionReason(targetBusiness.rejection_reason || '');
    setRejectionError('');
    setBusinessActionStatus({ type: null, message: '' });
  }

  function cancelRejectBusiness() {
    setRejectingBusiness(null);
    setRejectionReason('');
    setRejectionError('');
  }

  async function handleConfirmRejectBusiness(event) {
    event.preventDefault();
    if (!rejectingBusiness) {
      return;
    }
    const trimmed = rejectionReason.trim();
    if (!trimmed) {
      setRejectionError('Please provide a reason for rejecting this business.');
      return;
    }

    setRejectionError('');
    setBusinessActionStatus({ type: null, message: '' });
    setActingBusinessId(rejectingBusiness.id);
    try {
      const updated = await rejectBusiness(rejectingBusiness.id, trimmed);
      setBusinesses((prev) =>
        prev.map((item) =>
          String(item.id) === String(updated.id) ? updated : item
        )
      );
      setRejectingBusiness(null);
      setRejectionReason('');
      setBusinessActionStatus({
        type: 'success',
        message: `Business "${updated.name}" has been rejected.`,
      });
    } catch (err) {
      setBusinessActionStatus({
        type: 'error',
        message:
          err?.message ||
          `Failed to reject business "${rejectingBusiness.name}".`,
      });
    } finally {
      setActingBusinessId(null);
    }
  }

  return (
    <div className="stack-lg">
      <header className="page-header">
        <div>
          <h1>Report Dashboard</h1>
          <p>
            Analyze registered businesses by category, area, status, and date range,
            export official PDF and Excel reports, and approve or reject business listings.
          </p>
        </div>

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.6rem' }}>
          <Button
            variant="danger"
            isLoading={exportingType === 'pdf'}
            disabled={isLoading || rows.length === 0 || Boolean(exportingType)}
            leftIcon={<FileText size={16} />}
            onClick={() => handleExport('pdf')}
          >
            Download PDF
          </Button>
          <Button
            variant="primary"
            isLoading={exportingType === 'xlsx'}
            disabled={isLoading || rows.length === 0 || Boolean(exportingType)}
            leftIcon={<FileSpreadsheet size={16} />}
            onClick={() => handleExport('xlsx')}
          >
            Download Excel
          </Button>
        </div>
      </header>

      <Alert variant={exportStatus.type}>{exportStatus.message}</Alert>

      <section className="filter-bar" aria-label="Report filters">
        <Input
          as="select"
          label="Category"
          name="category"
          value={filters.category}
          onChange={(event) => updateFilter('category', event.target.value)}
        >
          <option value="">All categories</option>
          {filterOptions.category.map((cat) => (
            <option key={cat} value={cat}>
              {cat}
            </option>
          ))}
        </Input>

        <Input
          as="select"
          label="Area / Sub-city"
          name="subCity"
          value={filters.subCity}
          onChange={(event) => updateFilter('subCity', event.target.value)}
        >
          <option value="">All areas</option>
          {filterOptions.sub_city.map((area) => (
            <option key={area} value={area}>
              {area}
            </option>
          ))}
        </Input>

        <Input
          as="select"
          label="Status"
          name="status"
          value={filters.status}
          onChange={(event) => updateFilter('status', event.target.value)}
        >
          <option value="">All statuses</option>
          <option value="approved">Approved</option>
          <option value="pending">Pending</option>
          <option value="rejected">Rejected</option>
        </Input>

        <Input
          type="date"
          label="From Date"
          name="startDate"
          value={filters.startDate}
          onChange={(event) => updateFilter('startDate', event.target.value)}
        />

        <Input
          type="date"
          label="To Date"
          name="endDate"
          value={filters.endDate}
          onChange={(event) => updateFilter('endDate', event.target.value)}
        />

        {hasFilters && (
          <Button
            variant="secondary"
            leftIcon={<RotateCcw size={14} />}
            onClick={resetFilters}
          >
            Reset filters
          </Button>
        )}
      </section>

      {isLoading && <LoadingState label="Loading report analytics..." count={3} />}

      {!isLoading && error && (
        <ErrorState
          title="Could not load analytics report"
          description={error}
          onRetry={() => loadReport(filters)}
        />
      )}

      {!isLoading && !error && rows.length === 0 && (
        <EmptyState
          title="No report data matches your filters"
          description="Adjust the category, area, status, or date range filter to populate charts and downloadable results."
          actionLabel="Reset filters"
          onAction={resetFilters}
        />
      )}

      {!isLoading && !error && rows.length > 0 && (
        <>
          <section className="stats-grid" aria-label="Report summary metrics">
            <div className="stat-card">
              <span className="stat-label">Total Businesses</span>
              <span className="stat-value">{totalBusinesses}</span>
              <span className="stat-hint">Matching active filters</span>
            </div>
            <div className="stat-card">
              <span className="stat-label">Categories Represented</span>
              <span className="stat-value">{byCategory.length}</span>
              <span className="stat-hint">Grouped industry sectors</span>
            </div>
            <div className="stat-card">
              <span className="stat-label">Areas Covered</span>
              <span className="stat-value">{byArea.length}</span>
              <span className="stat-hint">Sub-cities &amp; regional hubs</span>
            </div>
          </section>

          <ReportCharts byCategory={byCategory} byArea={byArea} />

          <ReportTable
            rows={rows}
            page={page}
            pageSize={pageSize}
            onPageChange={setPage}
            onPageSizeChange={(nextSize) => {
              setPageSize(nextSize);
              setPage(1);
            }}
          />
        </>
      )}

      <Card
        padding="lg"
        title="Business Listing Approvals"
        subtitle="Approve or reject submitted business listings so owners receive status notifications."
        headerAction={
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <Building2 size={16} color="#078930" aria-hidden="true" />
            <select
              aria-label="Filter businesses by status"
              className="field-control"
              style={{ width: 'auto', padding: '0.35rem 0.6rem' }}
              value={businessFilter}
              onChange={(event) => setBusinessFilter(event.target.value)}
            >
              <option value="pending">Pending</option>
              <option value="approved">Approved</option>
              <option value="rejected">Rejected</option>
              <option value="">All businesses</option>
            </select>
          </div>
        }
      >
        <div className="stack-md">
          <Alert variant={businessActionStatus.type}>
            {businessActionStatus.message}
          </Alert>

          {rejectingBusiness && (
            <form
              noValidate
              onSubmit={handleConfirmRejectBusiness}
              aria-label="Reject business listing form"
              style={{
                padding: '1rem',
                borderRadius: '0.75rem',
                border: '1px solid #fecaca',
                background: '#fef2f2',
              }}
            >
              <div className="stack-sm">
                <strong style={{ color: '#991b1b' }}>
                  Reject &ldquo;{rejectingBusiness.name}&rdquo;
                </strong>
                <Input
                  as="textarea"
                  rows={2}
                  label="Rejection reason"
                  name="rejectionReason"
                  placeholder="Explain why this business listing was rejected..."
                  value={rejectionReason}
                  error={rejectionError}
                  onChange={(event) => setRejectionReason(event.target.value)}
                  required
                />
                <div style={{ display: 'flex', gap: '0.5rem', justifyContent: 'flex-end' }}>
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    onClick={cancelRejectBusiness}
                    disabled={
                      String(actingBusinessId) === String(rejectingBusiness.id)
                    }
                  >
                    Cancel
                  </Button>
                  <Button
                    type="submit"
                    size="sm"
                    variant="danger"
                    isLoading={
                      String(actingBusinessId) === String(rejectingBusiness.id)
                    }
                  >
                    Confirm Rejection
                  </Button>
                </div>
              </div>
            </form>
          )}

          {isLoadingBusinesses && (
            <LoadingState label="Loading business listings..." count={2} />
          )}

          {!isLoadingBusinesses && businessesError && (
            <ErrorState
              title="Could not load business listings"
              description={businessesError}
              onRetry={loadBusinesses}
            />
          )}

          {!isLoadingBusinesses &&
            !businessesError &&
            filteredBusinesses.length === 0 && (
              <EmptyState
                title="No business listings match this status filter"
                description="Switch the status dropdown to view other submitted businesses."
              />
            )}

          {!isLoadingBusinesses &&
            !businessesError &&
            filteredBusinesses.length > 0 && (
              <div className="table-wrap">
                <table
                  className="data-table"
                  aria-label="Business approvals table"
                >
                  <thead>
                    <tr>
                      <th>Business</th>
                      <th>Category</th>
                      <th>Area</th>
                      <th>Owner Email</th>
                      <th>Status</th>
                      <th style={{ textAlign: 'right' }}>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredBusinesses.map((item) => {
                      const bizStatus = String(
                        item.status || 'pending'
                      ).toLowerCase();
                      const busy =
                        String(actingBusinessId) === String(item.id);
                      return (
                        <tr key={item.id}>
                          <td>
                            <Link
                              to={`/business/${item.id}`}
                              style={{ fontWeight: 600, color: '#078930' }}
                            >
                              {item.name}
                            </Link>
                            {item.rejection_reason && bizStatus === 'rejected' && (
                              <div
                                style={{
                                  fontSize: '0.8rem',
                                  color: '#991b1b',
                                  marginTop: '0.2rem',
                                }}
                              >
                                Reason: {item.rejection_reason}
                              </div>
                            )}
                          </td>
                          <td>{item.category || '—'}</td>
                          <td>{item.sub_city || item.city || '—'}</td>
                          <td>{item.owner_email || item.email || '—'}</td>
                          <td>
                            <StatusBadge status={bizStatus} />
                          </td>
                          <td style={{ textAlign: 'right' }}>
                            <div
                              style={{
                                display: 'inline-flex',
                                gap: '0.4rem',
                                justifyContent: 'flex-end',
                              }}
                            >
                              {bizStatus !== 'approved' && (
                                <Button
                                  size="sm"
                                  variant="primary"
                                  isLoading={busy}
                                  leftIcon={<CheckCircle2 size={14} />}
                                  onClick={() => handleApproveBusiness(item)}
                                >
                                  Approve
                                </Button>
                              )}
                              {bizStatus !== 'rejected' && (
                                <Button
                                  size="sm"
                                  variant="danger"
                                  isLoading={busy}
                                  leftIcon={<XCircle size={14} />}
                                  onClick={() => startRejectBusiness(item)}
                                >
                                  Reject
                                </Button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
        </div>
      </Card>
    </div>
  );
}

/**
 * Role-aware Dashboard: regular users manage their own registered businesses without
 * analytics charts or report downloads; admins get full analytics, exports, and business approvals.
 */
export function Reports() {
  const auth = useAuth();
  if (auth?.isAdmin) {
    return <AdminDashboard />;
  }
  return <MemberDashboard user={auth?.user} />;
}

export default Reports;
