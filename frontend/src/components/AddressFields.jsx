import { Field } from './ui.jsx';

export const emptyAddress = () => ({ label: 'Main', line1: '', line2: '', city: '', state: '', postalCode: '', country: 'Sri Lanka', isPrimary: false });

/** Inputs for one address. `errors` uses field names relative to the address (line1, city, …). */
export default function AddressFields({ value, onChange, errors = {} }) {
  const set = (k) => (e) => onChange({ ...value, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value });
  return (
    <div className="form-grid">
      <Field label="Label" error={errors.label} hint="e.g. Home, Office, Warehouse">
        <input value={value.label} onChange={set('label')} />
      </Field>
      <Field label="Address line 1" error={errors.line1} required>
        <input value={value.line1} onChange={set('line1')} />
      </Field>
      <Field label="Address line 2" error={errors.line2}>
        <input value={value.line2 || ''} onChange={set('line2')} />
      </Field>
      <Field label="City" error={errors.city} required>
        <input value={value.city} onChange={set('city')} />
      </Field>
      <Field label="State / province" error={errors.state}>
        <input value={value.state || ''} onChange={set('state')} />
      </Field>
      <Field label="Postal code" error={errors.postalCode}>
        <input value={value.postalCode || ''} onChange={set('postalCode')} />
      </Field>
      <Field label="Country" error={errors.country} required>
        <input value={value.country} onChange={set('country')} />
      </Field>
      <label className="check">
        <input type="checkbox" checked={!!value.isPrimary} onChange={set('isPrimary')} /> Primary address
      </label>
    </div>
  );
}

/** Picks the errors for address `prefix` (e.g. "addresses.0.") out of a flat field-error map. */
export const errorsFor = (fieldErrors, prefix) =>
  Object.fromEntries(Object.entries(fieldErrors).filter(([k]) => k.startsWith(prefix)).map(([k, v]) => [k.slice(prefix.length), v]));
