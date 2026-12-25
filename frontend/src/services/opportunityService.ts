
import axios from "axios";

import type {
  Opportunity,
  OpportunityCreate,
  OpportunityUpdate,
  OpportunityStageUpdate,
  OpportunityListResponse,
  OpportunityFilters,
  OpportunityStats,
} from "../types/opportunity";

// Backend base URL
const API_BASE_URL = (
  import.meta.env.VITE_API_URL ||
  "http://127.0.0.1:8000"
).replace(/\/+$/, "");

// Opportunity API endpoint
const OPPORTUNITY_ENDPOINT =
  "/api/v1/opportunities";

// Axios instance
const opportunityApi = axios.create({
  baseURL: API_BASE_URL,
  timeout: 15000,
  headers: {
    "Content-Type": "application/json",
    Accept: "application/json",
  },
});

// Generate authentication headers
function getAuthHeaders(token: string) {
  if (!token.trim()) {
    throw new Error(
      "Authentication required. Please log in."
    );
  }

  return {
    Authorization: `Bearer ${token.trim()}`,
  };
}

// Remove empty filter parameters
function buildFilterParams(
  filters: OpportunityFilters
): Record<string, string | number> {
  const params: Record<string, string | number> = {};

  if (filters.search?.trim()) {
    params.search = filters.search.trim();
  }

  if (filters.stage) {
    params.stage = filters.stage;
  }

  if (filters.currency) {
    params.currency = filters.currency;
  }

  if (filters.owner_id !== undefined) {
    params.owner_id = filters.owner_id;
  }

  if (filters.lead_id !== undefined) {
    params.lead_id = filters.lead_id;
  }

  if (filters.page !== undefined) {
    params.page = filters.page;
  }

  if (filters.page_size !== undefined) {
    params.page_size = filters.page_size;
  }

  return params;
}

// 1. Retrieve all opportunities
export async function getOpportunities(
  token: string,
  filters: OpportunityFilters = {}
): Promise<OpportunityListResponse> {
  const response =
    await opportunityApi.get<OpportunityListResponse>(
      OPPORTUNITY_ENDPOINT,
      {
        headers: getAuthHeaders(token),
        params: buildFilterParams(filters),
      }
    );

  return response.data;
}

// 2. Retrieve an opportunity by ID
export async function getOpportunity(
  token: string,
  opportunityId: number
): Promise<Opportunity> {
  const response =
    await opportunityApi.get<Opportunity>(
      `${OPPORTUNITY_ENDPOINT}/${opportunityId}`,
      {
        headers: getAuthHeaders(token),
      }
    );

  return response.data;
}

// 3. Create a new opportunity
export async function createOpportunity(
  token: string,
  data: OpportunityCreate
): Promise<Opportunity> {
  const response =
    await opportunityApi.post<Opportunity>(
      OPPORTUNITY_ENDPOINT,
      data,
      {
        headers: getAuthHeaders(token),
      }
    );

  return response.data;
}

// 4. Update an existing opportunity
export async function updateOpportunity(
  token: string,
  opportunityId: number,
  data: OpportunityUpdate
): Promise<Opportunity> {
  const response =
    await opportunityApi.patch<Opportunity>(
      `${OPPORTUNITY_ENDPOINT}/${opportunityId}`,
      data,
      {
        headers: getAuthHeaders(token),
      }
    );

  return response.data;
}

// 5. Update opportunity sales stage
export async function updateOpportunityStage(
  token: string,
  opportunityId: number,
  data: OpportunityStageUpdate
): Promise<Opportunity> {
  const response =
    await opportunityApi.patch<Opportunity>(
      `${OPPORTUNITY_ENDPOINT}/${opportunityId}/stage`,
      data,
      {
        headers: getAuthHeaders(token),
      }
    );

  return response.data;
}

// 6. Retrieve opportunity statistics
export async function getOpportunityStats(
  token: string
): Promise<OpportunityStats> {
  const response =
    await opportunityApi.get<OpportunityStats>(
      `${OPPORTUNITY_ENDPOINT}/stats`,
      {
        headers: getAuthHeaders(token),
      }
    );

  return response.data;
}

// Retrieve every matching opportunity
// Required for the complete Kanban board
export async function getAllOpportunities(
  token: string,
  filters: Omit<
    OpportunityFilters,
    "page" | "page_size"
  > = {}
): Promise<Opportunity[]> {
  const opportunities = new Map<number, Opportunity>();

  let page = 1;
  const pageSize = 100;
  const maxPages = 100;

  while (page <= maxPages) {
    const response = await getOpportunities(token, {
      ...filters,
      page,
      page_size: pageSize,
    });

    for (const opportunity of response.opportunities) {
      opportunities.set(
        opportunity.id,
        opportunity
      );
    }

    const reachedLastPage =
      page * pageSize >= response.total;

    if (
      reachedLastPage ||
      response.opportunities.length === 0
    ) {
      return Array.from(opportunities.values());
    }

    page += 1;
  }

  throw new Error(
    "Too many opportunities to load. Please apply filters."
  );
}

// FastAPI validation error structure
interface ValidationErrorItem {
  loc?: Array<string | number>;
  msg?: string;
  type?: string;
}

interface ApiErrorResponse {
  detail?: string | ValidationErrorItem[];
}

// Extract readable API error messages
export function getOpportunityErrorMessage(
  error: unknown
): string {
  if (axios.isAxiosError<ApiErrorResponse>(error)) {
    if (!error.response) {
      if (error.code === "ECONNABORTED") {
        return "The request timed out. Please try again.";
      }

      return (
        "Unable to connect to the server. " +
        "Please verify that the backend is running."
      );
    }

    const status = error.response.status;
    const detail = error.response.data?.detail;

    if (status === 401) {
      return (
        "Your session is invalid or expired. " +
        "Please log in again."
      );
    }

    if (status >= 500) {
      return (
        "An internal server error occurred. " +
        "Please try again later."
      );
    }

    // FastAPI business-rule error messages
    if (typeof detail === "string") {
      return detail;
    }

    // FastAPI field validation errors
    if (Array.isArray(detail)) {
      const messages = detail.map((item) => {
        const field = item.loc
          ?.filter(
            (part) =>
              part !== "body" &&
              part !== "query" &&
              part !== "path"
          )
          .join(".");

        const message =
          item.msg || "Invalid value";

        return field
          ? `${field}: ${message}`
          : message;
      });

      if (messages.length > 0) {
        return messages.join("; ");
      }
    }

    switch (status) {
      case 400:
        return "Invalid opportunity request.";

      case 403:
        return (
          "You do not have permission " +
          "to perform this operation."
        );

      case 404:
        return "Opportunity not found.";

      case 409:
        return (
          "This operation conflicts with " +
          "the current opportunity state."
        );

      case 422:
        return (
          "Please check the entered values " +
          "and try again."
        );

      default:
        return `Request failed with status ${status}.`;
    }
  }

  if (error instanceof Error) {
    return error.message;
  }

  return "An unexpected error occurred.";
}

// Identify authentication errors
export function isOpportunityAuthenticationError(
  error: unknown
): boolean {
  return (
    axios.isAxiosError(error) &&
    error.response?.status === 401
  );
}
