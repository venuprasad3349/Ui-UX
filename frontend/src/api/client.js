import axios from 'axios';

const baseURL = import.meta.env.VITE_API_BASE_URL || '/api';

export const apiClient = axios.create({
  baseURL,
  timeout: 45000,
  headers: {
    'Content-Type': 'application/json',
  },
});

const FRIENDLY_ERROR_MESSAGES = {
  ECONNABORTED: 'The request timed out while waiting for the server. Please try again.',
  ERR_NETWORK: 'Unable to reach the analysis server. Check your connection or backend status.',
};

apiClient.interceptors.response.use(
  (response) => response,
  async (error) => {
    const config = error?.config;
    const status = error?.response?.status;
    const method = (config?.method || '').toLowerCase();
    const isTransient = !error?.response || status === 502 || status === 503 || status === 504;

    if (config && method === 'get' && isTransient && (config.__retryCount || 0) < 2) {
      config.__retryCount = (config.__retryCount || 0) + 1;
      await new Promise((resolve) => setTimeout(resolve, 700 * config.__retryCount));
      return apiClient.request(config);
    }

    const rawCode = error?.code;
    const serverMsg = error?.response?.data?.error || error?.response?.data?.message;
    const message =
      serverMsg ||
      FRIENDLY_ERROR_MESSAGES[rawCode] ||
      (status >= 500
        ? 'The analysis service encountered a temporary error. Please retry in a moment.'
        : error?.message) ||
      'Unexpected network error';
    return Promise.reject(new Error(message));
  }
);
