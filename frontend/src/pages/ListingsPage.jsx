import { useCallback, useEffect, useMemo, useState } from 'react';
import { MapPin, RotateCcw } from 'lucide-react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { BusinessCard } from '../components/BusinessCard.jsx';
import { CategoryFilter } from '../components/CategoryFilter.jsx';
import { MapView } from '../components/MapView.jsx';
import { SearchBar } from '../components/SearchBar.jsx';
import {
  Button,
  EmptyState,
  ErrorState,
  Input,
  LoadingState,
} from '../components/shared/index.js';
import {
  getCategories,
  getPublicBusinesses,
  searchBusinesses,
} from '../services/api.js';

const CITY_CENTERS = {
  'Addis Ababa': { lat: 9.0054, lng: 38.7636, zoom: 12 },
  Hawassa: { lat: 7.0504, lng: 38.4955, zoom: 13 },
  'Bahir Dar': { lat: 11.5742, lng: 37.3614, zoom: 13 },
  'Dire Dawa': { lat: 9.6009, lng: 41.8501, zoom: 13 },
  Mekelle: { lat: 13.4967, lng: 39.4753, zoom: 13 },
  Adama: { lat: 8.54, lng: 39.27, zoom: 13 },
};

const RADIUS_OPTIONS = [
  { value: 0, label: 'Any distance (Nationwide)' },
  { value: 5, label: 'Within 5 km' },
  { value: 10, label: 'Within 10 km' },
  { value: 25, label: 'Within 25 km' },
  { value: 100, label: 'Within 100 km' },
];

const PAGE_SIZE = 20;

/**
 * Interactive Map & Listings directory page using nationwide paginated public search
 * and spatial PostGIS radius search, synced with Leaflet markers and popups.
 */
export function ListingsPage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();

  const [businesses, setBusinesses] = useState([]);
  const [totalCount, setTotalCount] = useState(0);
  const [page, setPage] = useState(1);
  const [backendCategories, setBackendCategories] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState('');

  const [query, setQuery] = useState(() => searchParams.get('q') || '');
  const [category, setCategory] = useState(() => searchParams.get('category') || '');
  const [city, setCity] = useState(() => searchParams.get('city') || '');
  const [radiusKm, setRadiusKm] = useState(() => Number(searchParams.get('radius') || 0));
  const [selectedId, setSelectedId] = useState(null);

  const activeCenter = CITY_CENTERS[city] || CITY_CENTERS['Addis Ababa'];
  const mapCenter = useMemo(
    () => [activeCenter.lat, activeCenter.lng],
    [activeCenter.lat, activeCenter.lng]
  );

  const loadDirectory = useCallback(async () => {
    setIsLoading(true);
    setError('');
    try {
      if (radiusKm > 0) {
        const radiusItems = await searchBusinesses({
          latitude: activeCenter.lat,
          longitude: activeCenter.lng,
          radiusKm,
          category,
          limit: 100,
        });
        const term = query.trim().toLowerCase();
        const filtered = term
          ? radiusItems.filter((b) =>
              [b.name, b.category, b.sub_city, b.city, b.address, b.description]
                .filter(Boolean)
                .join(' ')
                .toLowerCase()
                .includes(term)
            )
          : radiusItems;
        setBusinesses(filtered);
        setTotalCount(filtered.length);
      } else {
        const pageData = await getPublicBusinesses({
          q: query,
          category,
          city,
          page,
          pageSize: PAGE_SIZE,
        });
        setBusinesses(pageData.results);
        setTotalCount(pageData.count);
      }
    } catch (err) {
      setError(err?.message || 'Unable to load directory listings.');
    } finally {
      setIsLoading(false);
    }
  }, [query, category, city, radiusKm, page, activeCenter.lat, activeCenter.lng]);

  useEffect(() => {
    getCategories()
      .then((list) => setBackendCategories(Array.isArray(list) ? list : []))
      .catch(() => {});
  }, []);

  useEffect(() => {
    loadDirectory();
  }, [loadDirectory]);

  const categories = useMemo(() => {
    const names = new Set(backendCategories.map((c) => c.name).filter(Boolean));
    businesses.forEach((b) => {
      if (b.category) names.add(b.category);
    });
    return Array.from(names).sort();
  }, [backendCategories, businesses]);

  const cities = useMemo(() => {
    const merged = new Set(Object.keys(CITY_CENTERS));
    businesses.forEach((b) => {
      if (b.city) merged.add(b.city);
      if (b.sub_city) merged.add(b.sub_city);
    });
    return Array.from(merged);
  }, [businesses]);

  const totalPages = Math.max(1, Math.ceil(totalCount / PAGE_SIZE));
  const hasFilters = Boolean(query || category || city || radiusKm > 0);

  function resetFilters() {
    setQuery('');
    setCategory('');
    setCity('');
    setRadiusKm(0);
    setPage(1);
    setSelectedId(null);
  }

  return (
    <div className="stack-md">
      <header className="page-header">
        <div>
          <h1>Map &amp; Listings</h1>
          <p className="tabular-nums">
            Showing {isLoading ? 0 : businesses.length} of {isLoading ? 0 : totalCount}{' '}
            {totalCount === 1 ? 'business' : 'businesses'}
            {city ? ` near ${city}` : ' across Ethiopia'}
            {radiusKm > 0 ? ` within ${radiusKm} km` : ''}.
          </p>
        </div>

        <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center' }}>
          {hasFilters && (
            <Button
              variant="ghost"
              size="sm"
              leftIcon={<RotateCcw size={14} />}
              onClick={resetFilters}
            >
              Reset filters
            </Button>
          )}
          <Button size="sm" onClick={() => navigate('/submissions')}>
            Submit a Listing
          </Button>
        </div>
      </header>

      <section className="filter-bar" aria-label="Directory filters">
        <SearchBar
          value={query}
          onChange={(val) => {
            setPage(1);
            setQuery(val);
          }}
        />
        <CategoryFilter
          categories={categories}
          value={category}
          onChange={(val) => {
            setPage(1);
            setCategory(val);
          }}
        />
        <Input
          as="select"
          name="city"
          value={city}
          onChange={(event) => {
            setSelectedId(null);
            setPage(1);
            setCity(event.target.value);
          }}
          aria-label="Filter by city"
          leftIcon={<MapPin size={15} />}
        >
          <option value="">All Ethiopian cities</option>
          {cities.map((item) => (
            <option key={item} value={item}>
              {item}
            </option>
          ))}
        </Input>
        <Input
          as="select"
          name="radius"
          value={String(radiusKm)}
          onChange={(event) => {
            setPage(1);
            setRadiusKm(Number(event.target.value));
          }}
          aria-label="Filter by radius"
        >
          {RADIUS_OPTIONS.map((opt) => (
            <option key={opt.value} value={opt.value}>
              {opt.label}
            </option>
          ))}
        </Input>
      </section>

      {isLoading && (
        <LoadingState label="Loading map and business listings..." count={4} />
      )}

      {!isLoading && error && (
        <ErrorState
          title="Could not load map and business listings"
          description={error}
          onRetry={loadDirectory}
        />
      )}

      {!isLoading && !error && businesses.length === 0 && (
        <EmptyState
          title="No matching businesses found"
          description="Try widening your radius filter, selecting another city, or clearing search keywords."
          actionLabel="Clear all filters"
          onAction={resetFilters}
        />
      )}

      {!isLoading && !error && businesses.length > 0 && (
        <>
          <div className="split-map-layout">
            <div className="listings-column" aria-label="Business listings">
              {businesses.map((business) => (
                <BusinessCard
                  key={business.id}
                  business={business}
                  selected={String(selectedId) === String(business.id)}
                  onSelect={(id) => setSelectedId(id)}
                />
              ))}
            </div>

            <div className="map-column">
              <MapView
                businesses={businesses}
                selectedId={selectedId}
                center={mapCenter}
                zoom={city ? activeCenter.zoom : 6}
                onSelectBusiness={(id) => setSelectedId(id)}
                onNavigateDetails={(id) => navigate(`/business/${id}`)}
              />
            </div>
          </div>

          {radiusKm === 0 && totalPages > 1 && (
            <div className="pagination-bar">
              <span className="tabular-nums">
                Page {page} of {totalPages}
              </span>
              <div style={{ display: 'flex', gap: '0.5rem' }}>
                <Button
                  variant="secondary"
                  size="sm"
                  disabled={page <= 1}
                  onClick={() => setPage((p) => p - 1)}
                >
                  Previous
                </Button>
                <Button
                  variant="secondary"
                  size="sm"
                  disabled={page >= totalPages}
                  onClick={() => setPage((p) => p + 1)}
                >
                  Next
                </Button>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}

export default ListingsPage;
