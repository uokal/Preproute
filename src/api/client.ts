import axios, { AxiosError } from "axios";
import { authStorage } from "./authStorage";

type ApiErrorData = {
  message?: string;
  error?: string;
  errors?: Record<string, string[]> | Array<{ msg?: string; message?: string }>;
};

export const API_BASE_URL =
  import.meta.env.VITE_API_BASE_URL || "/api";

export const apiClient = axios.create({
  baseURL: API_BASE_URL,
  timeout: 15000,
  headers: {
    "Content-Type": "application/json"
  }
});

apiClient.interceptors.request.use((config) => {
  const token = authStorage.getToken();
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

apiClient.interceptors.response.use(
  (response) => response,
  (error: AxiosError<ApiErrorData>) => {
    if (error.response?.status === 401) {
      authStorage.clear();
      if (window.location.pathname !== "/login") {
        window.location.assign("/login");
      }
    }
    return Promise.reject(error);
  }
);

export const getApiErrorMessage = (error: unknown, fallback = "Something went wrong. Please try again.") => {
  if (axios.isAxiosError<ApiErrorData>(error)) {
    if (error.code === "ECONNABORTED") return "The request timed out. Please try again.";
    if (!error.response) return "Unable to reach the server. Check your connection and try again.";

    const validationErrors = error.response.data?.errors;
    const validationMessage = Array.isArray(validationErrors)
      ? validationErrors.map((item) => item.msg ?? item.message).find(Boolean)
      : Object.values(validationErrors ?? {}).flat()[0];
    if (validationMessage) return validationMessage;
    const serverMessage = error.response.data?.message ?? error.response.data?.error;
    if (serverMessage) return serverMessage;

    if (error.response.status === 400) return "Please review the submitted information and try again.";
    if (error.response.status === 401) return "Your session has expired. Please sign in again.";
    if (error.response.status === 403) return "You do not have permission to perform this action.";
    if (error.response.status === 404) return "We could not find the requested resource.";
    if (error.response.status === 409) return "This change conflicts with the current server state. Refresh and try again.";
    if (error.response.status === 422) return "Please review the highlighted fields and try again.";
    if (error.response.status >= 500) return "The server is having trouble. Please try again shortly.";

    return error.message ?? fallback;
  }
  if (error instanceof Error) return error.message;
  return fallback;
};

export type ApiEnvelope<T> = {
  status: string;
  message?: string;
  data: T;
};
