
import {
  useCallback,
  useEffect,
  useState,
  useRef,
} from "react";

import {
  BriefcaseBusiness,
  Activity,
  Trophy,
  TrendingUp,
  Plus,
  RefreshCw,
  AlertCircle,
  LoaderCircle,
  X,
  Lock,
} from "lucide-react";

import OpportunityBoard from "../components/OpportunityBoard";
import RevenueDashboard from "../components/RevenueDashboard";
import OpportunityForm from "../components/OpportunityForm";

import type {
  OpportunityLeadOption,
  OpportunityOwnerOption,
} from "../components/OpportunityForm";

import type {
  Opportunity,
  OpportunityStats,
  OpportunityFilters,
  OpportunityStage,
  OpportunityCurrency,
} from "../types/opportunity";

import {
  getOpportunityStageConfig,
  OPPORTUNITY_STAGES,
  OPPORTUNITY_CURRENCIES,
} from "../types/opportunity";

import {
  getOpportunities,
  getOpportunity,
  getOpportunityStats,
  getOpportunityErrorMessage,
  isOpportunityAuthenticationError,
} from "../services/opportunityService";

import {
  getOpportunityPermissions,
  canCreateSalesOpportunity,
  isRecognizedRole,
} from "../utils/opportunityPermissions";

import "./SalesPipeline.css";
import "./PipelineFilters.css";

import {api} from "../services/workspace";

interface SalesPipelineProps {
  token: string;
  userId: number;
  userRole: string;
  leads: OpportunityLeadOption[];
  owners?: OpportunityOwnerOption[];
  onUnauthorized?: () => void;
}

type ModalState =
  | { type: "none" }
  | { type: "create" }
  | {
      type: "edit";
      opportunity: Opportunity;
    }
  | {
      type: "view";
      opportunity: Opportunity;
    };

function formatMoney(
  value: string,
  currency: string
): string {
  const amount = Number(value);

  if (!Number.isFinite(amount)) {
    return `${currency} —`;
  }

  return `${currency} ${amount.toLocaleString(
    "en-US",
    {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }
  )}`;
}

export default function SalesPipeline({
  token,
  userId,
  userRole,
  leads,
  owners = [],
  onUnauthorized,
}: SalesPipelineProps) {
  // Centralized permission context
  const context = {
    userId,
    userRole,
  };

  const validUser =
    Number.isInteger(userId) &&
    userId > 0 &&
    isRecognizedRole(userRole) &&
    Boolean(token.trim());

  const canCreate =
    validUser &&
    canCreateSalesOpportunity(context);

  // Pipeline state
  const [opportunities, setOpportunities] =
    useState<Opportunity[]>([]);

  const [stats, setStats] =
    useState<OpportunityStats | null>(null);

  const [loading, setLoading] =
    useState(true);

  const [detailLoading, setDetailLoading] =
    useState(false);

  const [error, setError] =
    useState("");

  const [success, setSuccess] =
    useState("");

  const [modal, setModal] =
    useState<ModalState>({
      type: "none",
    });

  // Search, filters and pagination
  const [filters, setFilters] =
    useState<OpportunityFilters>({});

  const [searchDraft, setSearchDraft] =
    useState("");

  const [page, setPage] =
    useState(1);

  const [pageSize, setPageSize] =
    useState(20);

  const [total, setTotal] =
    useState(0);

  const requestId = useRef(0);

  const totalPages = Math.max(
    1,
    Math.ceil(total / pageSize)
  );

  function changeFilters(
    next: OpportunityFilters
  ) {
    setFilters(next);
    setPage(1);
  }

  // API error handling
  const handleError = useCallback(
    (requestError: unknown) => {
      setError(
        getOpportunityErrorMessage(
          requestError
        )
      );

      if (
        isOpportunityAuthenticationError(
          requestError
        )
      ) {
        onUnauthorized?.();
      }
    },
    [onUnauthorized]
  );

  // Load opportunities and revenue statistics
  const loadPipeline = useCallback(
    async () => {
      const id = ++requestId.current;

      if (!validUser) {
        setOpportunities([]);
        setStats(null);
        setTotal(0);
        setLoading(false);
        return;
      }

      setLoading(true);
      setError("");

      try {
        const [
          opportunityData,
          statisticsData,
        ] = await Promise.all([
          getOpportunities(token, {
            ...filters,
            page,
            page_size: pageSize,
          }),

          getOpportunityStats(token),
        ]);

        if (id !== requestId.current) {
          return;
        }

        setTotal(opportunityData.total);

        const lastPage = Math.max(
          1,
          Math.ceil(
            opportunityData.total / pageSize
          )
        );

        if (page > lastPage) {
          setPage(lastPage);
          return;
        }

        setOpportunities(
          opportunityData.opportunities
        );

        setStats(statisticsData);
      } catch (requestError: unknown) {
        if (id === requestId.current) {
          setStats(null);
          setOpportunities([]);

          handleError(requestError);
        }
      } finally {
        if (id === requestId.current) {
          setLoading(false);
        }
      }
    },
    [
      token,
      handleError,
      filters,
      page,
      pageSize,
      validUser,
    ]
  );

  useEffect(() => {
    // Cancel scheduled loads and invalidate responses for previous filters.
    const timer = window.setTimeout(() => void loadPipeline(), 0);
    const invalidate = () => { requestId.current += 1; };
    return () => {
      window.clearTimeout(timer);
      invalidate();
    };
  }, [loadPipeline]);

  // Automatically dismiss success notifications
  useEffect(() => {
    if (!success) {
      return;
    }

    const timer = window.setTimeout(
      () => setSuccess(""),
      4000
    );

    return () => {
      window.clearTimeout(timer);
    };
  }, [success]);

  // Company lookup
  const companyNames: Record<
    number,
    string
  > = {};

  for (const lead of leads) {
    companyNames[lead.id] =
      lead.company_name;
  }

  // Employee lookup
  const ownerNames: Record<
    number,
    string
  > = {};

  for (const owner of owners) {
    ownerNames[owner.id] =
      owner.full_name;
  }

  // Refresh eligibility after saves and stage transitions, including paged-out deals.
  const [eligible,setEligible]=useState<number[]>([]);
  useEffect(()=>{
    if (!canCreate) return;
    const controller=new AbortController();
    api.get<number[]>("/eligible-leads",{signal:controller.signal})
      .then(({data})=>{if(!controller.signal.aborted)setEligible(data);})
      .catch(e=>{if(!controller.signal.aborted)handleError(e);});
    return ()=>controller.abort();
  },[canCreate,opportunities,handleError]);

  // Only authorized employees can create opportunities.
  // Sales Executives can only select their own qualified leads.
  // Duplicate open opportunities are checked by the backend.
  const availableLeads = leads.filter(
    (lead) =>
      canCreate &&
      lead.status === "qualified" && eligible.includes(lead.id) &&
      (
        userRole !== "Sales Executive" ||
        lead.owner_id === userId
      )
  );

  function closeModal() {
    setModal({
      type: "none",
    });
  }

  // Create opportunity permission
  function handleCreate() {
    if (
      !canCreate ||
      loading ||
      detailLoading ||
      Boolean(error)
    ) {
      return;
    }

    setModal({
      type: "create",
    });
  }

  // View opportunity permission
  async function handleView(
    opportunity: Opportunity
  ) {
    const permissions =
      getOpportunityPermissions(
        opportunity,
        context
      );

    if (
      detailLoading ||
      !validUser ||
      !permissions.canView
    ) {
      return;
    }

    setDetailLoading(true);
    setError("");

    try {
      const details =
        await getOpportunity(
          token,
          opportunity.id
        );

      setModal({
        type: "view",
        opportunity: details,
      });
    } catch (requestError: unknown) {
      handleError(requestError);
    } finally {
      setDetailLoading(false);
    }
  }

  // Edit opportunity permission
  function handleEdit(
    opportunity: Opportunity
  ) {
    const permissions =
      getOpportunityPermissions(
        opportunity,
        context
      );

    if (
      !validUser ||
      detailLoading ||
      !permissions.canEdit
    ) {
      return;
    }

    setModal({
      type: "edit",
      opportunity,
    });
  }

  // Refresh after stage changes
  function handleStageChanged(
    opportunity: Opportunity
  ) {
    const stageConfig =
      getOpportunityStageConfig(
        opportunity.stage
      );

    setSuccess(
      `Opportunity moved to ${stageConfig.label} successfully.`
    );

    void loadPipeline();
  }

  // Refresh after create or edit
  function handleSaved(
    _opportunity: Opportunity
  ) {
    const wasEditing =
      modal.type === "edit";

    setModal({
      type: "none",
    });

    setSuccess(
      wasEditing
        ? "Opportunity updated successfully."
        : "Opportunity created successfully."
    );

    void loadPipeline();
  }

  // Restrict invalid user access
  if (!validUser) {
    return (
      <main className="sp-page">
        <div
          className="sp-error"
          role="alert"
        >
          <Lock size={20} />

          <span>
            Access restricted. Please log in
            with a valid CRM account.
          </span>
        </div>
      </main>
    );
  }

  return (
    <main className="sp-page">

      {/* Page header */}
      <header className="sp-header">
        <div>
          <div className="sp-eyebrow">
            CRM / SALES
          </div>

          <h1>Sales Pipeline</h1>

          <p>
            Manage opportunities and track
            your sales performance.
          </p>
        </div>

        <div className="sp-header-actions">
          <button
            type="button"
            className="sp-secondary-button"
            onClick={() => void loadPipeline()}
            disabled={loading || detailLoading}
          >
            <RefreshCw
              size={17}
              className={
                loading ? "sp-spinner" : ""
              }
            />

            Refresh
          </button>

          {canCreate && (
            <button
              type="button"
              className="sp-primary-button"
              disabled={
                loading ||
                detailLoading ||
                Boolean(error)
              }
              onClick={handleCreate}
            >
              <Plus size={18} />

              New Opportunity
            </button>
          )}
        </div>
      </header>

      {/* Read-only access notification */}
      {!canCreate && (
        <div className="sp-closed-notice">
          <Lock size={17} />

          Read-only access. You can view
          opportunities and revenue forecasts.
        </div>
      )}

      {/* Error notification */}
      {error && (
        <div
          className="sp-error"
          role="alert"
        >
          <AlertCircle size={20} />

          <span>{error}</span>

          <button
            type="button"
            onClick={() => void loadPipeline()}
            disabled={loading}
          >
            Retry
          </button>
        </div>
      )}

      {/* Success notification */}
      {success && (
        <div
          className="sp-success"
          role="status"
        >
          {success}
        </div>
      )}

      {/* Sales statistics */}
      <section
        className="sp-stats-grid"
        aria-label="Sales statistics"
      >
        <article className="sp-stat-card">
          <div className="sp-stat-icon sp-blue">
            <BriefcaseBusiness size={22} />
          </div>

          <div>
            <span>Total Opportunities</span>

            <strong>
              {stats?.total_opportunities ?? "—"}
            </strong>
          </div>
        </article>

        <article className="sp-stat-card">
          <div className="sp-stat-icon sp-purple">
            <Activity size={22} />
          </div>

          <div>
            <span>Open Opportunities</span>

            <strong>
              {stats?.open_opportunities ?? "—"}
            </strong>
          </div>
        </article>

        <article className="sp-stat-card">
          <div className="sp-stat-icon sp-green">
            <Trophy size={22} />
          </div>

          <div>
            <span>Closed Won</span>

            <strong>
              {stats?.closed_won ?? "—"}
            </strong>
          </div>
        </article>

        <article className="sp-stat-card">
          <div className="sp-stat-icon sp-orange">
            <TrendingUp size={22} />
          </div>

          <div>
            <span>Win Rate</span>

            <strong>
              {stats
                ? `${stats.win_rate}%`
                : "—"}
            </strong>
          </div>
        </article>
      </section>

      {/* Revenue dashboard */}
      <RevenueDashboard
        stats={stats}
        loading={loading}
      />

      {/* Search and filters */}
      <form
        className="pf-toolbar"
        onSubmit={(event) => {
          event.preventDefault();

          changeFilters({
            ...filters,
            search:
              searchDraft.trim() || undefined,
          });
        }}
      >
        <h2>Search &amp; Filters</h2>

        <div className="pf-search">
          <label>
            Search company or opportunity

            <input
              value={searchDraft}
              maxLength={200}
              onChange={(event) =>
                setSearchDraft(
                  event.target.value
                )
              }
              placeholder="Search opportunities..."
            />
          </label>

          <button
            type="submit"
            className="sp-primary-button"
            disabled={loading}
          >
            Search
          </button>
        </div>

        <div className="pf-fields">

          {/* Stage filter */}
          <label>
            Sales stage

            <select
              value={filters.stage ?? ""}
              disabled={loading}
              onChange={(event) =>
                changeFilters({
                  ...filters,
                  stage: (
                    event.target.value ||
                    undefined
                  ) as OpportunityStage | undefined,
                })
              }
            >
              <option value="">
                All stages
              </option>

              {OPPORTUNITY_STAGES.map(
                (stage) => (
                  <option
                    key={stage.value}
                    value={stage.value}
                  >
                    {stage.label}
                  </option>
                )
              )}
            </select>
          </label>

          {/* Currency filter */}
          <label>
            Currency

            <select
              value={filters.currency ?? ""}
              disabled={loading}
              onChange={(event) =>
                changeFilters({
                  ...filters,
                  currency: (
                    event.target.value ||
                    undefined
                  ) as OpportunityCurrency | undefined,
                })
              }
            >
              <option value="">
                All currencies
              </option>

              {OPPORTUNITY_CURRENCIES.map(
                (currency) => (
                  <option
                    key={currency.value}
                    value={currency.value}
                  >
                    {currency.label}
                  </option>
                )
              )}
            </select>
          </label>

          {/* Owner filter */}
          <label>
            Owner

            <select
              value={filters.owner_id ?? ""}
              disabled={loading}
              onChange={(event) =>
                changeFilters({
                  ...filters,
                  owner_id:
                    event.target.value
                      ? Number(event.target.value)
                      : undefined,
                })
              }
            >
              <option value="">
                All owners
              </option>

              {owners.map((owner) => (
                <option
                  key={owner.id}
                  value={owner.id}
                >
                  {owner.full_name}
                </option>
              ))}
            </select>
          </label>

          {/* Lead filter */}
          <label>
            Lead

            <select
              value={filters.lead_id ?? ""}
              disabled={loading}
              onChange={(event) =>
                changeFilters({
                  ...filters,
                  lead_id:
                    event.target.value
                      ? Number(event.target.value)
                      : undefined,
                })
              }
            >
              <option value="">
                All leads
              </option>

              {leads.map((lead) => (
                <option
                  key={lead.id}
                  value={lead.id}
                >
                  {lead.company_name}
                  {" (#"}
                  {lead.id}
                  {")"}
                </option>
              ))}
            </select>
          </label>

          {/* Page size */}
          <label>
            Records per page

            <select
              value={pageSize}
              disabled={loading}
              onChange={(event) => {
                setPageSize(
                  Number(event.target.value)
                );

                setPage(1);
              }}
            >
              {[5, 10, 20, 50, 100].map(
                (size) => (
                  <option
                    key={size}
                    value={size}
                  >
                    {size}
                  </option>
                )
              )}
            </select>
          </label>
        </div>

        <div className="pf-footer">
          <span>
            Revenue statistics cover all
            opportunities. Board counts
            cover this page only.
          </span>

          <button
            type="button"
            className="sp-secondary-button"
            disabled={loading}
            onClick={() => {
              setSearchDraft("");
              changeFilters({});
              setPageSize(20);
            }}
          >
            Reset filters
          </button>
        </div>
      </form>

      {/* Kanban board heading */}
      <div className="sp-board-heading">
        <div>
          <h2>Opportunity Board</h2>

          <p>
            Track opportunities across
            all five sales stages.
          </p>
        </div>

        <span className="sp-board-total">
          {loading
            ? "Loading..."
            : error
              ? "Results unavailable"
              : `${total} matching opportunities`}
        </span>
      </div>

      {/* Opportunity detail loading */}
      {detailLoading && (
        <div
          className="sp-detail-loading"
          role="status"
        >
          <LoaderCircle
            size={18}
            className="sp-spinner"
          />

          Loading opportunity details...
        </div>
      )}

      {/* Kanban board */}
      {loading ? (
        <div
          className="sp-loading"
          role="status"
        >
          <LoaderCircle
            size={32}
            className="sp-spinner"
          />

          <p>Loading sales pipeline...</p>
        </div>
      ) : error ? (
        <p role="status">
          Results unavailable. Please retry.
        </p>
      ) : opportunities.length === 0 ? (
        <p className="pf-empty">
          No matching opportunities.
          Try changing your filters.
        </p>
      ) : (
        <OpportunityBoard
          token={token}
          opportunities={opportunities}
          userId={userId}
          userRole={userRole}
          companyNames={companyNames}
          ownerNames={ownerNames}
          onView={(opportunity) =>
            void handleView(opportunity)
          }
          onEdit={handleEdit}
          onStageChanged={handleStageChanged}
          onUnauthorized={onUnauthorized}
        />
      )}

      {/* Pagination */}
      {!error && (
        <nav
          className="pf-pagination"
          aria-label="Opportunity pages"
        >
          <span>
            {loading
              ? "Loading..."
              : total === 0
                ? "0 results"
                : `Showing ${
                    (page - 1) * pageSize + 1
                  }-${Math.min(
                    page * pageSize,
                    total
                  )} of ${total}`}
          </span>

          <button
            type="button"
            className="sp-secondary-button"
            disabled={loading || page <= 1}
            onClick={() => setPage(1)}
          >
            First
          </button>

          <button
            type="button"
            className="sp-secondary-button"
            disabled={loading || page <= 1}
            onClick={() =>
              setPage((previous) => previous - 1)
            }
          >
            Previous
          </button>

          <span>
            Page {page} of {totalPages}
          </span>

          <button
            type="button"
            className="sp-secondary-button"
            disabled={
              loading || page >= totalPages
            }
            onClick={() =>
              setPage((previous) => previous + 1)
            }
          >
            Next
          </button>

          <button
            type="button"
            className="sp-secondary-button"
            disabled={
              loading || page >= totalPages
            }
            onClick={() =>
              setPage(totalPages)
            }
          >
            Last
          </button>
        </nav>
      )}

      {/* Create opportunity modal */}
      {modal.type === "create" &&
        canCreate && (
          <OpportunityForm
            key="create"
            token={token}
            userId={userId}
            userRole={userRole}
            leads={availableLeads}
            owners={owners}
            onClose={closeModal}
            onSuccess={handleSaved}
            onUnauthorized={onUnauthorized}
          />
        )}

      {/* Edit opportunity modal */}
      {modal.type === "edit" &&
        getOpportunityPermissions(
          modal.opportunity,
          context
        ).canEdit && (
          <OpportunityForm
            key={`edit-${modal.opportunity.id}`}
            token={token}
            userId={userId}
            userRole={userRole}
            leads={leads}
            owners={owners}
            opportunity={modal.opportunity}
            onClose={closeModal}
            onSuccess={handleSaved}
            onUnauthorized={onUnauthorized}
          />
        )}

      {/* View opportunity modal */}
      {modal.type === "view" &&
        getOpportunityPermissions(
          modal.opportunity,
          context
        ).canView && (
          <div
            className="sp-detail-overlay"
            onClick={closeModal}
          >
            <section
              className="sp-detail-modal"
              role="dialog"
              aria-modal="true"
              aria-labelledby="sp-detail-title"
              onClick={(event) =>
                event.stopPropagation()
              }
            >
              <header className="sp-detail-header">
                <div>
                  <span>
                    Opportunity #
                    {modal.opportunity.id}
                  </span>

                  <h2 id="sp-detail-title">
                    {modal.opportunity.title}
                  </h2>
                </div>

                <button
                  type="button"
                  className="sp-icon-button"
                  onClick={closeModal}
                  aria-label="Close details"
                >
                  <X size={22} />
                </button>
              </header>

              <div className="sp-detail-body">
                <div className="sp-detail-grid">

                  <div>
                    <span>Company</span>

                    <strong>
                      {companyNames[
                        modal.opportunity.lead_id
                      ] ??
                        `Lead #${modal.opportunity.lead_id}`}
                    </strong>
                  </div>

                  <div>
                    <span>Owner</span>

                    <strong>
                      {ownerNames[
                        modal.opportunity.owner_id
                      ] ??
                        `Owner #${modal.opportunity.owner_id}`}
                    </strong>
                  </div>

                  <div>
                    <span>Estimated Value</span>

                    <strong>
                      {formatMoney(
                        modal.opportunity.estimated_value,
                        modal.opportunity.currency
                      )}
                    </strong>
                  </div>

                  <div>
                    <span>Sales Stage</span>

                    <strong
                      style={{
                        color:
                          getOpportunityStageConfig(
                            modal.opportunity.stage
                          ).color,
                      }}
                    >
                      {
                        getOpportunityStageConfig(
                          modal.opportunity.stage
                        ).label
                      }
                    </strong>
                  </div>

                  <div>
                    <span>Probability</span>

                    <strong>
                      {modal.opportunity.probability}%
                    </strong>
                  </div>

                  <div>
                    <span>Expected Close Date</span>

                    <strong>
                      {modal.opportunity.expected_close_date ??
                        "Not scheduled"}
                    </strong>
                  </div>

                  <div>
                    <span>Actual Close Date</span>

                    <strong>
                      {modal.opportunity.actual_close_date ??
                        "Not closed"}
                    </strong>
                  </div>

                  <div>
                    <span>Currency</span>

                    <strong>
                      {modal.opportunity.currency}
                    </strong>
                  </div>
                </div>

                <div className="sp-detail-section">
                  <h3>Description</h3>

                  <p>
                    {modal.opportunity.description ||
                      "No description provided."}
                  </p>
                </div>

                <div className="sp-detail-section">
                  <h3>Notes</h3>

                  <p>
                    {modal.opportunity.notes ||
                      "No notes provided."}
                  </p>
                </div>

                {modal.opportunity.loss_reason && (
                  <div className="sp-detail-section sp-loss-reason">
                    <h3>Loss Reason</h3>

                    <p>
                      {modal.opportunity.loss_reason}
                    </p>
                  </div>
                )}

                {/* Closed opportunity restriction */}
                {getOpportunityPermissions(
                  modal.opportunity,
                  context
                ).isClosed && (
                  <div className="sp-closed-notice">
                    <Lock size={17} />

                    This opportunity is closed
                    and cannot be modified.
                  </div>
                )}
              </div>

              <footer className="sp-detail-footer">
                <button
                  type="button"
                  className="sp-secondary-button"
                  onClick={closeModal}
                >
                  Close
                </button>

                {/* Authorized edit action */}
                {getOpportunityPermissions(
                  modal.opportunity,
                  context
                ).canEdit && (
                  <button
                    type="button"
                    className="sp-primary-button"
                    onClick={() =>
                      handleEdit(
                        modal.opportunity
                      )
                    }
                  >
                    Edit Opportunity
                  </button>
                )}
              </footer>
            </section>
          </div>
        )}
    </main>
  );
}
