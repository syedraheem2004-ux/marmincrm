
import {
  useState,
  useEffect,
  useCallback,
} from "react";

import axios from "axios";
import { useNavigate } from "react-router-dom";

import {
  Users,
  UserPlus,
  Phone,
  CheckCircle,
  XCircle,
  Flag,
  TrendingUp,
  ArrowRightLeft,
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
import LeadForm from "../components/LeadForm";

import LeadStatusForm from "../components/LeadStatusForm";
import { getAllowedStatuses } from "../types/lead";

import { useAuth } from "../context/useAuth";

import {
  getLeads,
  getLead,
  createLead,
  updateLead,
  updateLeadStatus,
  getLeadStats,
  getLeadError,
} from "../services/leadService";

import type {
  Lead,
  LeadCreate,
  LeadStats,
  LeadStatus,
  LeadPriority,
  LeadSource,
} from "../types/lead";

import {
  LEAD_STATUS_LABELS,
  LEAD_PRIORITY_LABELS,
  LEAD_SOURCE_LABELS,
} from "../types/lead";

import "./Leads.css";

const PAGE_SIZE = 10;

const INITIAL_STATS: LeadStats = {
  total_leads: 0,
  new: 0,
  contacted: 0,
  qualified: 0,
  unqualified: 0,
  converted: 0,
  high_priority: 0,
  conversion_rate: 0,
};

export default function Leads() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();

  const [leads, setLeads] = useState<Lead[]>([]);
  const [stats, setStats] = useState<LeadStats>(INITIAL_STATS);

  const [search, setSearch] = useState("");
  const [status, setStatus] = useState<LeadStatus | "">("");
  const [priority, setPriority] = useState<LeadPriority | "">("");
  const [source, setSource] = useState<LeadSource | "">("");
  const [country, setCountry] = useState("");
  const [ownerFilter, setOwnerFilter] = useState("");

  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [reloadKey, setReloadKey] = useState(0);

  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  const [formOpen, setFormOpen] = useState(false);
  const [editingLead, setEditingLead] = useState<Lead | null>(null);
  const [viewingLead, setViewingLead] = useState<Lead | null>(null);
  const [statusLead, setStatusLead] = useState<Lead | null>(null);
  const [busy, setBusy] = useState(false);

  const isManager =
    user?.role === "Super Admin" ||
    user?.role === "Sales Manager";

  const isSalesExecutive =
    user?.role === "Sales Executive";

  const canCreate = isManager || isSalesExecutive;

  const canEdit = (lead: Lead) =>
    lead.status !== "converted" &&
    (
      isManager ||
      (isSalesExecutive && lead.owner_id === user?.id)
    );

  const handleUnauthorized = useCallback(() => {
    logout();
    navigate("/login", { replace: true });
  }, [logout, navigate]);

  const handleError = useCallback((err: unknown) => {
    if (
      axios.isAxiosError(err) &&
      err.response?.status === 401
    ) {
      handleUnauthorized();
      return;
    }

    setError(getLeadError(err));
  }, [handleUnauthorized]);

  useEffect(() => {
    let cancelled = false;

    const timer = window.setTimeout(async () => {
      setLoading(true);
      setError("");
      try {
        const parsedOwner = Number(ownerFilter);

        if (
          ownerFilter &&
          (!Number.isSafeInteger(parsedOwner) || parsedOwner < 1)
        ) {
          throw new Error("Invalid owner ID");
        }

        const [leadData, statsData] = await Promise.all([
          getLeads({
            search: search.trim(),
            status,
            priority,
            source,
            country: country.trim(),
            owner_id: ownerFilter ? parsedOwner : undefined,
            page,
            page_size: PAGE_SIZE,
          }),
          getLeadStats(),
        ]);

        if (cancelled) return;

        const lastPage = Math.max(
          1,
          Math.ceil(leadData.total / PAGE_SIZE)
        );

        if (page > lastPage) {
          setPage(lastPage);
          return;
        }

        setLeads(leadData.leads);
        setTotal(leadData.total);
        setStats(statsData);
      } catch (err) {
        if (!cancelled) {
          setLeads([]);
          setTotal(0);
          handleError(err);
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
    priority,
    source,
    country,
    ownerFilter,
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
    setPriority("");
    setSource("");
    setCountry("");
    setOwnerFilter("");
    setPage(1);
  };

  const openCreateForm = () => {
    setEditingLead(null);
    setSuccess("");
    setFormOpen(true);
  };

  const openEditForm = (lead: Lead) => {
    setEditingLead(lead);
    setSuccess("");
    setFormOpen(true);
  };

  const handleSave = async (data: LeadCreate) => {
    if (editingLead) {
      await updateLead(editingLead.id, data);
      setSuccess("Lead updated successfully.");
    } else {
      await createLead(data);
      resetFilters();
      setSuccess("New lead created successfully.");
    }

    refresh();
  };

  const handleStatusSave = async (newStatus: LeadStatus) => {
    if (!statusLead) return;

    await updateLeadStatus(statusLead.id, newStatus);

    setSuccess("Lead status updated successfully.");
    refresh();
  };

  const handleView = async (id: number) => {
    setBusy(true);
    setError("");

    try {
      const lead = await getLead(id);
      setViewingLead(lead);
    } catch (err) {
      handleError(err);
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
      label: "Total Leads",
      value: stats.total_leads,
      icon: Users,
      color: "blue",
    },
    {
      label: "New Leads",
      value: stats.new,
      icon: UserPlus,
      color: "gray",
    },
    {
      label: "Contacted",
      value: stats.contacted,
      icon: Phone,
      color: "cyan",
    },
    {
      label: "Qualified",
      value: stats.qualified,
      icon: CheckCircle,
      color: "green",
    },
    {
      label: "Unqualified",
      value: stats.unqualified,
      icon: XCircle,
      color: "red",
    },
    {
      label: "Converted",
      value: stats.converted,
      icon: ArrowRightLeft,
      color: "purple",
    },
    {
      label: "High Priority",
      value: stats.high_priority,
      icon: Flag,
      color: "orange",
    },
    {
      label: "Conversion Rate",
      value: `${stats.conversion_rate}%`,
      icon: TrendingUp,
      color: "purple",
    },
  ];

  return (
    <div className="lm-layout">
      <Sidebar />

      <main className="lm-main">
        <header className="lm-header">
          <div>
            <h1>Lead Management</h1>
            <p>
              Manage prospects, sales activities and lead assignments.
            </p>
          </div>

          {canCreate && (
            <button
              className="lm-primary-button"
              onClick={openCreateForm}
            >
              <Plus size={19} />
              Add Lead
            </button>
          )}
        </header>

        <div className="lm-stats-grid">
          {statCards.map((item) => {
            const Icon = item.icon;

            return (
              <article
                className="lm-stat-card"
                key={item.label}
              >
                <div className={`lm-stat-icon ${item.color}`}>
                  <Icon size={21} />
                </div>
                <div>
                  <span>{item.label}</span>
                  <h2>{loading || error ? "—" : item.value}</h2>
                </div>
              </article>
            );
          })}
        </div>

        <section className="lm-distribution">
          <h3>Lead Distribution</h3>
          <p>Overall lead status breakdown</p>

          <div className="lm-distribution-grid">
            {(
              Object.keys(LEAD_STATUS_LABELS) as LeadStatus[]
            ).map((item) => {
              const value = stats[item];

              const percentage = stats.total_leads
                ? (value / stats.total_leads) * 100
                : 0;

              return (
                <div className="lm-distribution-item" key={item}>
                  <div className="lm-distribution-label">
                    <span>{LEAD_STATUS_LABELS[item]}</span>
                    <strong>{loading || error ? "—" : value}</strong>
                  </div>

                  <div className="lm-progress-track">
                    <div
                      className={`lm-progress-fill ${item}`}
                      style={{
                        width: `${loading || error ? 0 : percentage}%`,
                      }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        {success && (
          <div className="lm-success" role="status">
            {success}
            <button
              className="lm-icon-button"
              onClick={() => setSuccess("")}
              aria-label="Dismiss success message"
            >
              <X size={17} />
            </button>
          </div>
        )}

        {error && (
          <div className="lm-error" role="alert">
            {error}
          </div>
        )}

        <section className="lm-table-panel">
          <div className="lm-panel-header">
            <div>
              <h2>All Leads</h2>
              <p>View and manage your sales prospects.</p>
            </div>

            <button
              className="lm-secondary-button"
              onClick={refresh}
              disabled={loading}
            >
              <RefreshCw size={16} />
              Refresh
            </button>
          </div>

          <div className="lm-filters">
            <div className="lm-search">
              <Search size={18} />

              <input
                aria-label="Search leads"
                placeholder="Search company, contact or email..."
                value={search}
                maxLength={200}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setPage(1);
                }}
              />
            </div>

            <select
              aria-label="Filter by status"
              value={status}
              onChange={(e) => {
                setStatus(e.target.value as LeadStatus | "");
                setPage(1);
              }}
            >
              <option value="">All Statuses</option>

              {Object.entries(LEAD_STATUS_LABELS).map(
                ([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                )
              )}
            </select>

            <select
              aria-label="Filter by priority"
              value={priority}
              onChange={(e) => {
                setPriority(e.target.value as LeadPriority | "");
                setPage(1);
              }}
            >
              <option value="">All Priorities</option>

              {Object.entries(LEAD_PRIORITY_LABELS).map(
                ([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                )
              )}
            </select>

            <select
              aria-label="Filter by source"
              value={source}
              onChange={(e) => {
                setSource(e.target.value as LeadSource | "");
                setPage(1);
              }}
            >
              <option value="">All Sources</option>

              {Object.entries(LEAD_SOURCE_LABELS).map(
                ([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                )
              )}
            </select>

            <input
              aria-label="Filter by country"
              placeholder="Country"
              value={country}
              maxLength={100}
              onChange={(e) => {
                setCountry(e.target.value);
                setPage(1);
              }}
            />

            <input
              aria-label="Filter by owner ID"
              type="number"
              min={1}
              step={1}
              placeholder="Owner ID"
              value={ownerFilter}
              onChange={(e) => {
                const value = e.target.value;

                if (
                  value === "" ||
                  (Number.isSafeInteger(Number(value)) &&
                    Number(value) > 0)
                ) {
                  setOwnerFilter(value);
                  setPage(1);
                }
              }}
            />

            <button
              className="lm-secondary-button"
              onClick={resetFilters}
            >
              Clear Filters
            </button>
          </div>

          <div className="lm-table-scroll">
            <table className="lm-table">
              <thead>
                <tr>
                  <th>Company</th>
                  <th>Contact</th>
                  <th>Country</th>
                  <th>Source</th>
                  <th>Priority</th>
                  <th>Status</th>
                  <th>Owner</th>
                  <th>Actions</th>
                </tr>
              </thead>

              <tbody>
                {loading ? (
                  <tr>
                    <td colSpan={8} className="lm-empty">
                      Loading leads...
                    </td>
                  </tr>
                ) : leads.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="lm-empty">
                      {error
                        ? "Unable to load leads."
                        : "No leads found."}
                    </td>
                  </tr>
                ) : (
                  leads.map((lead) => (
                    <tr key={lead.id}>
                      <td>
                        <strong>{lead.company_name}</strong>
                        <small>{lead.industry || "—"}</small>
                      </td>

                      <td>
                        {lead.contact_name || "—"}
                        <small>{lead.email || ""}</small>
                      </td>

                      <td>{lead.country}</td>

                      <td>
                        {LEAD_SOURCE_LABELS[lead.source]}
                      </td>

                      <td>
                        <span
                          className={`lm-priority ${lead.priority}`}
                        >
                          {LEAD_PRIORITY_LABELS[lead.priority]}
                        </span>
                      </td>

                      <td>
                        <span className={`lm-status ${lead.status}`}>
                          {LEAD_STATUS_LABELS[lead.status]}
                        </span>
                      </td>

                      <td>#{lead.owner_id}</td>

                      <td>
                        <div className="lm-row-actions">
                          <button
                            className="lm-icon-button"
                            title="View lead"
                            aria-label={`View ${lead.company_name}`}
                            disabled={busy}
                            onClick={() => handleView(lead.id)}
                          >
                            <Eye size={17} />
                          </button>

                          {canEdit(lead) && (
                            <button
                              className="lm-icon-button"
                              title="Edit lead"
                              aria-label={`Edit ${lead.company_name}`}
                              onClick={() => openEditForm(lead)}
                            >
                              <Pencil size={17} />
                            </button>
                          )}

                          {canEdit(lead) &&
                            getAllowedStatuses(
                              lead.status,
                              isManager
                            ).length > 0 && (
                              <button
                                className="lm-icon-button"
                                title="Change status"
                                aria-label={`Change status of ${lead.company_name}`}
                                onClick={() => {
                                  setSuccess("");
                                  setStatusLead(lead);
                                }}
                              >
                                <ArrowRightLeft size={17} />
                              </button>
                            )}
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          <div className="lm-pagination">
            <span>
              {total === 0
                ? "Showing 0 leads"
                : `Showing ${(page - 1) * PAGE_SIZE + 1}–${Math.min(
                    page * PAGE_SIZE,
                    total
                  )} of ${total} leads`}
            </span>

            <div className="lm-page-buttons">
              <button
                className="lm-icon-button"
                aria-label="Previous page"
                disabled={page === 1 || loading}
                onClick={() => setPage((value) => value - 1)}
              >
                <ChevronLeft size={18} />
              </button>

              <span>
                Page {page} of {totalPages}
              </span>

              <button
                className="lm-icon-button"
                aria-label="Next page"
                disabled={page >= totalPages || loading}
                onClick={() => setPage((value) => value + 1)}
              >
                <ChevronRight size={18} />
              </button>
            </div>
          </div>
        </section>

        <footer className="lm-footer">
          Marmin Connect · Internal CRM Portfolio Prototype
        </footer>
      </main>

      {formOpen && (
        <LeadForm
          lead={editingLead}
          isManager={isManager}
          onClose={() => setFormOpen(false)}
          onSubmit={handleSave}
          onUnauthorized={handleUnauthorized}
        />
      )}

      {statusLead && (
        <LeadStatusForm
          lead={statusLead}
          isManager={isManager}
          onClose={() => setStatusLead(null)}
          onSubmit={handleStatusSave}
          onUnauthorized={handleUnauthorized}
        />
      )}

      {viewingLead && (
        <div className="lm-modal-overlay">
          <section
            className="lm-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="lead-details-title"
          >
            <div className="lm-modal-header">
              <div>
                <h2 id="lead-details-title">
                  {viewingLead.company_name}
                </h2>
                <p>Lead Details · #{viewingLead.id}</p>
              </div>

              <button
                className="lm-icon-button"
                aria-label="Close lead details"
                onClick={() => setViewingLead(null)}
              >
                <X size={20} />
              </button>
            </div>

            <div className="lm-details-grid">
              {[
                ["Contact Name", viewingLead.contact_name],
                ["Email", viewingLead.email],
                ["Phone", viewingLead.phone],
                ["Country", viewingLead.country],
                ["Industry", viewingLead.industry],
                ["ERP System", viewingLead.erp_system],
                ["Source", LEAD_SOURCE_LABELS[viewingLead.source]],
                ["Status", LEAD_STATUS_LABELS[viewingLead.status]],
                ["Priority", LEAD_PRIORITY_LABELS[viewingLead.priority]],
                ["Owner ID", viewingLead.owner_id],
                ["Converted Account", viewingLead.converted_account_id],
                [
                  "Created At",
                  new Date(viewingLead.created_at).toLocaleString(),
                ],
                [
                  "Updated At",
                  new Date(viewingLead.updated_at).toLocaleString(),
                ],
              ].map(([label, value]) => (
                <div className="lm-detail" key={label}>
                  <small>{label}</small>
                  <strong>{value ?? "—"}</strong>
                </div>
              ))}
            </div>

            <div className="lm-notes">
              <h3>Notes</h3>
              <p>{viewingLead.notes || "No notes available."}</p>
            </div>

            <div className="lm-modal-actions">
              <button
                className="lm-secondary-button"
                onClick={() => setViewingLead(null)}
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
