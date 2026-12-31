import {Link} from "react-router-dom";
import {
  useCallback,
  useEffect,
  useState,
} from "react";

import axios from "axios";

import { useNavigate } from "react-router-dom";

import {
  Building2,
  Users,
  ClipboardList,
  CheckCircle,
  Archive,
  Plus,
  Search,
  Pencil,
  Eye,
  RefreshCw,
  ChevronLeft,
  ChevronRight,
  X,
} from "lucide-react";

import Sidebar from "../components/Sidebar";
import AccountForm from "../components/AccountForm";

import { useAuth } from "../context/useAuth";

import {
  getAccounts,
  getAccount,
  getAccountStats,
  createAccount,
  updateAccount,
  archiveAccount,
  getAccountError,
} from "../services/accountService";

import type {
  Account,
  AccountCreate,
  AccountStats,
  AccountStatus,
} from "../types/account";

import "./Accounts.css";

const PAGE_SIZE = 10;

const initialStats: AccountStats = {
  total_accounts: 0,
  prospects: 0,
  onboarding: 0,
  active: 0,
  inactive: 0,
};

function Accounts() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();

  const [accounts, setAccounts] = useState<Account[]>([]);
  const [stats, setStats] =
    useState<AccountStats>(initialStats);

  const [search, setSearch] = useState(() => new URLSearchParams(location.search).get("search") || "");
  const [status, setStatus] =
    useState<AccountStatus | "">("");

  const [industry, setIndustry] = useState("");
  const [erpSystem, setErpSystem] = useState("");

  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  const [formOpen, setFormOpen] = useState(false);
  const [editingAccount, setEditingAccount] =
    useState<Account | null>(null);

  const [viewingAccount, setViewingAccount] =
    useState<Account | null>(null);

  const [busy, setBusy] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);

  const isManager =
    user?.role === "Super Admin" ||
    user?.role === "Sales Manager";

  const canCreate =
    isManager || user?.role === "Sales Executive";

  const canEdit = (account: Account) => {
    if (account.status === "inactive") {
      return false;
    }

    if (isManager) {
      return true;
    }

    return (
      account.owner_id === user?.id &&
      (
        user?.role === "Sales Executive" ||
        user?.role === "Account Manager"
      )
    );
  };

  const handleError = useCallback(
    (error: unknown) => {
      if (
        axios.isAxiosError(error) &&
        error.response?.status === 401
      ) {
        logout();
        navigate("/login", { replace: true });
        return;
      }

      setError(getAccountError(error));
    },
    [logout, navigate]
  );

  useEffect(() => {
    let cancelled = false;

    const timer = window.setTimeout(async () => {
      setLoading(true);
      setError("");
      try {
        const [result, statistics] =
          await Promise.all([
            getAccounts({
              search,
              status,
              industry,
              erp_system: erpSystem,
              page,
              page_size: PAGE_SIZE,
            }),
            getAccountStats(),
          ]);

        if (!cancelled) {
          setAccounts(result.accounts);
          setTotal(result.total);
          setStats(statistics);
        }
      } catch (error) {
        if (!cancelled) {
          handleError(error);
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    }, 300);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [
    search,
    status,
    industry,
    erpSystem,
    page,
    reloadKey,
    handleError,
  ]);

  const refresh = () => {
    setReloadKey((value) => value + 1);
  };

  const resetFilters = () => {
    setSearch("");
    setStatus("");
    setIndustry("");
    setErpSystem("");
    setPage(1);
  };

  const openCreateForm = () => {
    setEditingAccount(null);
    setFormOpen(true);
    setSuccess("");
  };

  const openEditForm = (account: Account) => {
    setEditingAccount(account);
    setFormOpen(true);
    setSuccess("");
  };

  const handleSave = async (data: AccountCreate) => {
    try {
      if (editingAccount) {
        await updateAccount(editingAccount.id, data);
        setSuccess("Customer updated successfully.");
      } else {
        await createAccount(data);
        setSuccess("Customer created successfully.");
        resetFilters();
      }

      refresh();
    } catch (error) {
      if (
        axios.isAxiosError(error) &&
        error.response?.status === 401
      ) {
        handleError(error);
      }

      throw error;
    }
  };

  const handleArchive = async (account: Account) => {
    const confirmed = window.confirm(
      `Archive ${account.company_name} (ID: ${account.id})? ` +
      "The customer record will be preserved."
    );

    if (!confirmed) return;

    setBusy(true);
    setError("");
    setSuccess("");

    try {
      await archiveAccount(account.id);

      setSuccess("Customer archived successfully.");

      setPage(1);
      refresh();
    } catch (error) {
      handleError(error);
    } finally {
      setBusy(false);
    }
  };

  const handleView = async (id: number) => {
    setBusy(true);
    setError("");

    try {
      const account = await getAccount(id);
      setViewingAccount(account);
    } catch (error) {
      handleError(error);
    } finally {
      setBusy(false);
    }
  };

  const totalPages = Math.max(
    1,
    Math.ceil(total / PAGE_SIZE)
  );

  const statCards = [
    {
      label: "Total Accounts",
      value: stats.total_accounts,
      icon: Building2,
      color: "blue",
    },
    {
      label: "Prospects",
      value: stats.prospects,
      icon: Users,
      color: "purple",
    },
    {
      label: "Onboarding",
      value: stats.onboarding,
      icon: ClipboardList,
      color: "orange",
    },
    {
      label: "Active",
      value: stats.active,
      icon: CheckCircle,
      color: "green",
    },
    {
      label: "Inactive",
      value: stats.inactive,
      icon: Archive,
      color: "gray",
    },
  ];

  return (
    <div className="ac-layout">
      <Sidebar />

      <main className="ac-main">
        <header className="ac-header">
          <div>
            <h1>Customer Accounts</h1>
            <p>
              Manage customer organizations and ERP details.
            </p>
          </div>

          {canCreate && (
            <button
              className="ac-primary-button"
              onClick={openCreateForm}
              disabled={busy}
            >
              <Plus size={19} />
              Add Customer
            </button>
          )}
        </header>

        {success && (
          <div className="ac-success" role="status">
            {success}

            <button
              className="ac-icon-button"
              onClick={() => setSuccess("")}
              aria-label="Dismiss notification"
            >
              <X size={18} />
            </button>
          </div>
        )}

        {error && (
          <div className="ac-error" role="alert">
            {error}
          </div>
        )}

        <section className="ac-stats-grid">
          {statCards.map((item) => {
            const Icon = item.icon;

            return (
              <div
                className="ac-stat-card"
                key={item.label}
              >
                <div
                  className={`ac-stat-icon ${item.color}`}
                >
                  <Icon size={22} />
                </div>

                <p>{item.label}</p>

                <h2>
                  {loading || error ? "—" : item.value}
                </h2>
              </div>
            );
          })}
        </section>

        <section className="ac-table-panel">
          <div className="ac-panel-header">
            <div>
              <h2>All Customers</h2>
              <p>Search and manage customer records.</p>
            </div>

            <button
              className="ac-secondary-button"
              onClick={refresh}
              disabled={loading || busy}
            >
              <RefreshCw size={16} />
              Refresh
            </button>
          </div>

          <div className="ac-filters">
            <label className="ac-search">
              <span>Company</span>

              <div className="ac-search-input">
                <Search size={18} />

                <input
                  value={search}
                  placeholder="Search company..."
                  onChange={(e) => {
                    setSearch(e.target.value);
                    setPage(1);
                  }}
                />
              </div>
            </label>

            <label>
              Status

              <select
                value={status}
                onChange={(e) => {
                  setStatus(
                    e.target.value as AccountStatus | ""
                  );
                  setPage(1);
                }}
              >
                <option value="">All statuses</option>
                <option value="prospect">Prospect</option>
                <option value="onboarding">
                  Onboarding
                </option>
                <option value="active">Active</option>
                <option value="inactive">Inactive</option>
              </select>
            </label>

            <label>
              Industry

              <input
                value={industry}
                placeholder="All industries"
                onChange={(e) => {
                  setIndustry(e.target.value);
                  setPage(1);
                }}
              />
            </label>

            <label>
              ERP System

              <input
                value={erpSystem}
                placeholder="All ERP systems"
                onChange={(e) => {
                  setErpSystem(e.target.value);
                  setPage(1);
                }}
              />
            </label>

            <button
              className="ac-secondary-button"
              onClick={resetFilters}
            >
              Reset
            </button>
          </div>

          {loading ? (
            <div className="ac-empty">
              Loading customer records...
            </div>
          ) : error ? (
            <div className="ac-empty">
              Unable to display customer records.
              <button
                className="ac-secondary-button"
                onClick={refresh}
              >
                Retry
              </button>
            </div>
          ) : accounts.length === 0 ? (
            <div className="ac-empty">
              <Building2 size={42} />
              <h3>No customers found</h3>
              <p>Try changing your search or filters.</p>
            </div>
          ) : (
            <div className="ac-table-scroll">
              <table className="ac-table">
                <thead>
                  <tr>
                    <th>Company</th>
                    <th>Industry</th>
                    <th>Country</th>
                    <th>ERP System</th>
                    <th>Status</th>
                    <th>Actions</th>
                  </tr>
                </thead>

                <tbody>
                  {accounts.map((account) => (
                    <tr key={account.id}>
                      <td>
                        <strong>
                          <Link to={"/projects?account="+account.id}>{account.company_name}</Link>
                        </strong>

                        <small>ID: {account.id}</small>
                      </td>

                      <td>{account.industry || "—"}</td>
                      <td>{account.country}</td>
                      <td>{account.erp_system || "—"}</td>

                      <td>
                        <span
                          className={
                            `ac-status ${account.status}`
                          }
                        >
                          {account.status}
                        </span>
                      </td>

                      <td>
                        <div className="ac-row-actions">
                          <button
                            className="ac-icon-button"
                            title="View customer"
                            aria-label="View customer"
                            disabled={busy}
                            onClick={() =>
                              handleView(account.id)
                            }
                          >
                            <Eye size={18} />
                          </button>

                          {canEdit(account) && (
                            <button
                              className="ac-icon-button"
                              title="Edit customer"
                              aria-label="Edit customer"
                              disabled={busy}
                              onClick={() =>
                                openEditForm(account)
                              }
                            >
                              <Pencil size={17} />
                            </button>
                          )}

                          {isManager &&
                            account.status !== "inactive" && (
                              <button
                                className="ac-icon-button danger"
                                title="Archive customer"
                                aria-label="Archive customer"
                                disabled={busy}
                                onClick={() =>
                                  handleArchive(account)
                                }
                              >
                                <Archive size={18} />
                              </button>
                            )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          <div className="ac-pagination">
            <span>
              {loading || error
                ? "—"
                : `${total} customer(s) found`}
            </span>

            <div className="ac-page-buttons">
              <button
                className="ac-icon-button"
                disabled={page <= 1 || loading || busy}
                aria-label="Previous page"
                onClick={() =>
                  setPage((value) => value - 1)
                }
              >
                <ChevronLeft size={20} />
              </button>

              <span>
                Page {page} of {totalPages}
              </span>

              <button
                className="ac-icon-button"
                disabled={
                  page >= totalPages || loading || busy
                }
                aria-label="Next page"
                onClick={() =>
                  setPage((value) => value + 1)
                }
              >
                <ChevronRight size={20} />
              </button>
            </div>
          </div>
        </section>
      </main>

      {formOpen && (
        <AccountForm
          account={editingAccount}
          onClose={() => {
            setFormOpen(false);
            setEditingAccount(null);
          }}
          onSubmit={handleSave}
        />
      )}

      {viewingAccount && (
        <div className="ac-modal-overlay">
          <section
            className="ac-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="account-details-title"
          >
            <div className="ac-modal-header">
              <div>
                <h2 id="account-details-title">
                  {viewingAccount.company_name}
                </h2>

                <p>Customer Details</p>
              </div>

              <button
                className="ac-icon-button"
                onClick={() => setViewingAccount(null)}
                aria-label="Close customer details"
              >
                <X size={22} />
              </button>
            </div>

            <div className="ac-details">
              {[
                ["Customer ID", viewingAccount.id],
                ["Company", viewingAccount.company_name],
                ["Industry", viewingAccount.industry],
                ["Country", viewingAccount.country],
                ["Website", viewingAccount.website],
                ["ERP System", viewingAccount.erp_system],
                ["Status", viewingAccount.status],
                ["Owner ID", viewingAccount.owner_id],
                [
                  "Created At",
                  new Date(
                    viewingAccount.created_at
                  ).toLocaleString(),
                ],
                [
                  "Updated At",
                  new Date(
                    viewingAccount.updated_at
                  ).toLocaleString(),
                ],
              ].map(([label, value]) => (
                <div
                  className="ac-detail-row"
                  key={label}
                >
                  <span>{label}</span>
                  <strong>{value ?? "—"}</strong>
                </div>
              ))}
            </div>

            <div className="ac-modal-actions">
              <button
                className="ac-secondary-button"
                onClick={() => setViewingAccount(null)}
              >
                Close
              </button>
            </div>
          </section>
        </div>
      )}
    </div>
  );
}

export default Accounts;
