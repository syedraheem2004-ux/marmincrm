import { useState } from "react";
import type { FormEvent } from "react";
import { X } from "lucide-react";

import type {
  Account,
  AccountCreate,
} from "../types/account";

import { getAccountError } from "../services/accountService";

import {countries,isEmirate} from "../locations";
interface AccountFormProps {
  account?: Account | null;
  onClose: () => void;
  onSubmit: (data: AccountCreate) => Promise<void>;
}

function AccountForm({
  account,
  onClose,
  onSubmit,
}: AccountFormProps) {
  const [companyName, setCompanyName] = useState(
    account?.company_name || ""
  );

  const [industry, setIndustry] = useState(
    account?.industry || ""
  );

  const [country, setCountry] = useState(
    account?.country || ""
  );

  const [website, setWebsite] = useState(
    account?.website || ""
  );

  const [erpSystem, setErpSystem] = useState(
    account?.erp_system || ""
  );

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const handleSubmit = async (
    event: FormEvent<HTMLFormElement>
  ) => {
    event.preventDefault();

    setError("");

    if (
      companyName.trim().length < 2 ||
      country.trim().length < 2
    ) {
      setError("Enter a valid company name and country.");
      return;
    }

    setSaving(true);

    try {
      await onSubmit({
        company_name: companyName.trim(),
        industry: industry.trim() || null,
        country: country.trim(),
        website: website.trim() || null,
        erp_system: erpSystem.trim() || null,
      });

      onClose();
    } catch (error) {
      setError(getAccountError(error));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="ac-modal-overlay">
      <section
        className="ac-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="account-form-title"
      >
        <div className="ac-modal-header">
          <div>
            <h2 id="account-form-title">
              {account ? "Edit Customer" : "Add Customer"}
            </h2>

            <p>
              {account
                ? "Update customer information."
                : "Register a new customer organization."}
            </p>
          </div>

          <button
            className="ac-icon-button"
            onClick={onClose}
            disabled={saving}
            aria-label="Close form"
          >
            <X size={22} />
          </button>
        </div>

        <form
          className="ac-form"
          onSubmit={handleSubmit}
        >
          {error && (
            <div className="ac-error" role="alert">
              {error}
            </div>
          )}

          <label>
            Company Name *
            <input
              value={companyName}
              onChange={(e) =>
                setCompanyName(e.target.value)
              }
              placeholder="Enter company name"
              required
              minLength={2}
              maxLength={200}
              autoFocus
              disabled={saving}
            />
          </label>

          <label>
            Industry
            <input
              value={industry}
              onChange={(e) =>
                setIndustry(e.target.value)
              }
              placeholder="e.g. Retail"
              maxLength={100}
              disabled={saving}
            />
          </label>

          <label>
            Country *
            <select name="country" required disabled={saving} value={country} onChange={e=>setCountry(e.target.value)}>
              <option value="">Choose country</option>
              {country&&!countries.includes(country)&&<option value={country}>{country} (existing)</option>}
              {countries.map(c=><option key={c} value={c}>{c==="UAE"?"UAE · United Arab Emirates":c}</option>)}
            </select>
          </label>
          {isEmirate(country)&&<button type="button" onClick={()=>setCountry("UAE")}>{country} is an emirate. Use UAE as country</button>}

          <label>
            Website
            <input
              type="url"
              value={website}
              onChange={(e) =>
                setWebsite(e.target.value)
              }
              placeholder="https://example.com"
              maxLength={255}
              disabled={saving}
            />
          </label>

          <label>
            ERP System
            <input
              value={erpSystem}
              onChange={(e) =>
                setErpSystem(e.target.value)
              }
              placeholder="e.g. SAP S/4HANA"
              maxLength={100}
              disabled={saving}
            />
          </label>

          <div className="ac-modal-actions">
            <button
              type="button"
              className="ac-secondary-button"
              onClick={onClose}
              disabled={saving}
            >
              Cancel
            </button>

            <button
              type="submit"
              className="ac-primary-button"
              disabled={saving}
            >
              {saving
                ? "Saving..."
                : account
                  ? "Save Changes"
                  : "Create Customer"}
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}

export default AccountForm;