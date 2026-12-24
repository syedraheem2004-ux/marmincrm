import axios from "axios";
import { getToken } from "./authService";

import type {
  Account,
  AccountCreate,
  AccountUpdate,
  AccountListResponse,
  AccountStats,
  AccountFilters,
} from "../types/account";

const api = axios.create({
  baseURL: `${
    import.meta.env.VITE_API_URL ||
    "http://127.0.0.1:8000"
  }/api/v1/accounts`,
  timeout: 15000,
});

api.interceptors.request.use((config) => {
  const token = getToken();

  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }

  return config;
});

export const getAccounts = async (
  filters: AccountFilters = {}
): Promise<AccountListResponse> => {
  const params = Object.fromEntries(
    Object.entries(filters).filter(
      ([, value]) =>
        value !== undefined &&
        value !== null &&
        value !== ""
    )
  );

  const response = await api.get<AccountListResponse>("", {
    params,
  });

  return response.data;
};

export const getAccount = async (
  id: number
): Promise<Account> => {
  const response = await api.get<Account>(`/${id}`);
  return response.data;
};

export const createAccount = async (
  data: AccountCreate
): Promise<Account> => {
  const response = await api.post<Account>("", data);
  return response.data;
};

export const updateAccount = async (
  id: number,
  data: AccountUpdate
): Promise<Account> => {
  const response = await api.patch<Account>(`/${id}`, data);
  return response.data;
};

export const archiveAccount = async (
  id: number
): Promise<Account> => {
  const response = await api.patch<Account>(
    `/${id}/archive`
  );

  return response.data;
};

export const getAccountStats =
  async (): Promise<AccountStats> => {
    const response = await api.get<AccountStats>("/stats");
    return response.data;
  };

export const getAccountError = (error: unknown): string => {
  if (axios.isAxiosError(error)) {
    const detail = error.response?.data?.detail;

    if (typeof detail === "string") {
      return detail;
    }

    if (Array.isArray(detail)) {
      return detail
        .map((item) => item.msg || "Invalid input")
        .join(", ");
    }

    if (!error.response) {
      return "Unable to connect to the backend server.";
    }
  }

  return "Something went wrong. Please try again.";
};