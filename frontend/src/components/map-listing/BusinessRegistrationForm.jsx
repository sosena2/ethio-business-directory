import { useEffect, useState } from 'react';
import { ArrowRight } from 'lucide-react';
import { getCategories, getSubCities, registerBusiness } from '../../services/api.js';
import { validateBusinessForm } from '../../services/validation.js';
import { Alert, Button, Card, Input } from '../shared/index.js';

const INITIAL_VALUES = {
  name: '',
  category: '',
  sub_city: '',
  address: '',
  phone: '',
  email: '',
  description: '',
};

/**
 * Form for registering a new Ethiopian business using backend category and sub-city IDs.
 */
export function BusinessRegistrationForm({
  categories: providedCategories,
  subCities: providedSubCities,
  onSuccess,
  onProceedToListing,
}) {
  const [categories, setCategories] = useState(providedCategories || []);
  const [subCities, setSubCities] = useState(providedSubCities || []);
  const [isLoadingLookups, setIsLoadingLookups] = useState(
    providedCategories === undefined || providedSubCities === undefined
  );
  const [lookupError, setLookupError] = useState('');

  const [values, setValues] = useState(INITIAL_VALUES);
  const [errors, setErrors] = useState({});
  const [status, setStatus] = useState({ type: null, message: '' });
  const [createdBusiness, setCreatedBusiness] = useState(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    if (providedCategories !== undefined && providedSubCities !== undefined) {
      setCategories(providedCategories);
      setSubCities(providedSubCities);
      setIsLoadingLookups(false);
      return;
    }

    let cancelled = false;
    async function loadLookups() {
      setIsLoadingLookups(true);
      setLookupError('');
      try {
        const [cats, areas] = await Promise.all([
          providedCategories !== undefined ? providedCategories : getCategories(),
          providedSubCities !== undefined ? providedSubCities : getSubCities(),
        ]);
        if (!cancelled) {
          setCategories(Array.isArray(cats) ? cats : []);
          setSubCities(Array.isArray(areas) ? areas : []);
        }
      } catch (err) {
        if (!cancelled) {
          setLookupError(
            err?.message || 'Unable to load categories and sub-cities.'
          );
        }
      } finally {
        if (!cancelled) {
          setIsLoadingLookups(false);
        }
      }
    }

    loadLookups();
    return () => {
      cancelled = true;
    };
  }, [providedCategories, providedSubCities]);

  function handleChange(event) {
    const { name, value } = event.target;
    setValues((prev) => ({ ...prev, [name]: value }));
    if (errors[name]) {
      setErrors((prev) => ({ ...prev, [name]: undefined }));
    }
  }

  async function handleSubmit(event) {
    event.preventDefault();
    setStatus({ type: null, message: '' });
    setCreatedBusiness(null);

    const validationErrors = validateBusinessForm(values);
    if (Object.keys(validationErrors).length > 0) {
      setErrors(validationErrors);
      return;
    }

    setErrors({});
    setIsSubmitting(true);

    try {
      const catValue = String(values.category).trim();
      const subCityValue = String(values.sub_city).trim();
      const payload = {
        name: values.name.trim(),
        category: /^\d+$/.test(catValue) ? Number(catValue) : catValue,
        sub_city: /^\d+$/.test(subCityValue) ? Number(subCityValue) : subCityValue,
        address: values.address.trim(),
        phone: values.phone.trim(),
        email: values.email.trim(),
        description: values.description.trim(),
      };
      const created = await registerBusiness(payload);
      setCreatedBusiness(created);
      setStatus({
        type: 'success',
        message: `Business "${created.name}" registered successfully (ID: ${created.id}).`,
      });
      setValues(INITIAL_VALUES);
      onSuccess?.(created);
    } catch (err) {
      setStatus({
        type: 'error',
        message: err?.message || 'Unable to register business. Please try again.',
      });
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <Card
      padding="lg"
      title="Register a Business"
      subtitle="Submit your business profile to appear in the Ethiopian Business Directory."
    >
      <form className="form-stack" onSubmit={handleSubmit} noValidate>
        {lookupError && <Alert variant="error">{lookupError}</Alert>}
        <Alert variant={status.type}>{status.message}</Alert>

        <div className="form-grid">
          <Input
            label="Business Name"
            name="name"
            value={values.name}
            onChange={handleChange}
            placeholder="e.g. Addis Coffee Roasters"
            required
            error={errors.name}
          />

          <Input
            as="select"
            label="Category"
            name="category"
            value={values.category}
            onChange={handleChange}
            disabled={isLoadingLookups}
            required
            error={errors.category}
          >
            <option value="">
              {isLoadingLookups ? 'Loading categories...' : 'Select a category'}
            </option>
            {categories.map((category) => (
              <option key={category.id} value={category.id}>
                {category.name}
              </option>
            ))}
          </Input>
        </div>

        <div className="form-grid">
          <Input
            label="Address"
            name="address"
            value={values.address}
            onChange={handleChange}
            placeholder="Street, sub-city, city (e.g. Bole Rd, Addis Ababa)"
            required
            error={errors.address}
          />

          <Input
            as="select"
            label="Area / Sub-city"
            name="sub_city"
            value={values.sub_city}
            onChange={handleChange}
            disabled={isLoadingLookups}
            required
            error={errors.sub_city}
          >
            <option value="">
              {isLoadingLookups ? 'Loading areas...' : 'Select an area / sub-city'}
            </option>
            {subCities.map((subCity) => (
              <option key={subCity.id} value={subCity.id}>
                {subCity.region_name
                  ? `${subCity.name} (${subCity.region_name})`
                  : subCity.name}
              </option>
            ))}
          </Input>
        </div>

        <div className="form-grid">
          <Input
            label="Phone Number"
            name="phone"
            type="tel"
            value={values.phone}
            onChange={handleChange}
            placeholder="+251911234567"
            hint="Use Ethiopian (+251 / 09...) or international format"
            required
            error={errors.phone}
          />

          <Input
            label="Email Address"
            name="email"
            type="email"
            value={values.email}
            onChange={handleChange}
            placeholder="contact@business.et"
            required
            error={errors.email}
          />
        </div>

        <Input
          as="textarea"
          label="Description"
          name="description"
          rows={4}
          value={values.description}
          onChange={handleChange}
          placeholder="Describe your products, services, and specialties..."
          required
          error={errors.description}
        />

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.75rem' }}>
          <Button type="submit" isLoading={isSubmitting} disabled={isLoadingLookups}>
            Register Business
          </Button>
          {createdBusiness && onProceedToListing && (
            <Button
              type="button"
              variant="secondary"
              leftIcon={<ArrowRight size={15} />}
              onClick={() => onProceedToListing(createdBusiness)}
            >
              Submit Listing for {createdBusiness.name}
            </Button>
          )}
        </div>
      </form>
    </Card>
  );
}

export default BusinessRegistrationForm;
