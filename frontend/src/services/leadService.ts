
import axios from "axios";
import { getToken } from "./authService";

import type {
  Lead,
  LeadCreate,
  LeadUpdate,
  LeadStatus,
  LeadFilters,
  LeadListResponse,
  LeadStats,
} from "../types/lead";

const API_URL =
  import.meta.env.VITE_API_URL || "http://127.0.0.1:8000";

const leadApi = axios.create({
  baseURL: `${API_URL}/api/v1/leads`,
  timeout: 15000,
});

leadApi.interceptors.request.use((config) => {
  const token = getToken();

  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }

  return config;
});

export const getLeads = async (
  filters: LeadFilters = {}
): Promise<LeadListResponse> => {
  const params = Object.fromEntries(
    Object.entries(filters).filter(
      ([, value]) =>
        value !== undefined &&
        value !== null &&
        value !== ""
    )
  );

  const response = await leadApi.get<LeadListResponse>("", {
    params,
  });

  return response.data;
};

export const getLead = async (
  id: number
): Promise<Lead> => {
  const response = await leadApi.get<Lead>(`/${id}`);
  return response.data;
};

export const createLead = async (
  data: LeadCreate
): Promise<Lead> => {
  const response = await leadApi.post<Lead>("", data);
  return response.data;
};

export const updateLead = async (
  id: number,
  data: LeadUpdate
): Promise<Lead> => {
  const response = await leadApi.patch<Lead>(`/${id}`, data);
  return response.data;
};

export const updateLeadStatus = async (
  id: number,
  status: LeadStatus
): Promise<Lead> => {
  const response = await leadApi.patch<Lead>(
    `/${id}/status`,
    { status }
  );

  return response.data;
};

export const getLeadStats = async (): Promise<LeadStats> => {
  const response = await leadApi.get<LeadStats>("/stats");
  return response.data;
};

export const getLeadError = (error: unknown): string => {
  if (axios.isAxiosError(error)) {
    const detail = error.response?.data?.detail;

    if (typeof detail === "string") {
      return detail;
    }

    if (Array.isArray(detail)) {
      return detail
        .map((item) => {
          const field = Array.isArray(item.loc)
            ? item.loc[item.loc.length - 1]
            : "Input";

          return `${field}: ${item.msg}`;
        })
        .join(" | ");
    }

    if (error.response?.status === 401) {
      return "Your session has expired. Please log in again.";
    }

    if (error.response?.status === 403) {
      return "You do not have permission for this operation.";
    }

    if (!error.response) {
      return "Unable to connect to the backend server.";
    }
  }

  return "Something went wrong. Please try again.";
};
