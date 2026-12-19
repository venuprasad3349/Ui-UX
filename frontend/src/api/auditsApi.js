import { apiClient } from './client';

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function getBaseUrl() {
  return import.meta.env.VITE_API_BASE_URL || '/api';
}

export const auditsApi = {
  async listAudits() {
    const { data } = await apiClient.get('/audits');
    return data;
  },

  async getAudit(id) {
    const { data } = await apiClient.get(`/audits/${id}`);
    return data;
  },

  async getProgress(id) {
    const { data } = await apiClient.get(`/audits/${id}/progress`);
    return data;
  },

  getEventsUrl(id) {
    return `${getBaseUrl()}/audits/${id}/events`;
  },

  subscribeToAuditProgress(id, onSnapshot, onError) {
    if (typeof EventSource === 'undefined') {
      return () => {};
    }
    const source = new EventSource(this.getEventsUrl(id));
    source.addEventListener('progress', (event) => {
      try {
        const snapshot = JSON.parse(event.data);
        onSnapshot?.(snapshot);
      } catch {
        // ignore malformed frame
      }
    });
    source.onerror = (err) => {
      onError?.(err);
    };
    return () => {
      source.close();
    };
  },

  async createAudit(payload) {
    const { data } = await apiClient.post('/audits', payload);
    return data;
  },

  async deleteAudit(id) {
    const { data } = await apiClient.delete(`/audits/${id}`);
    return data;
  },

  async compareSelected(auditIds, title) {
    const { data } = await apiClient.post('/audits/compare-selected', { auditIds, title });
    return data;
  },

  async pollAuditUntilSettled(id, activeStates = ['capturing', 'analyzing'], onProgress) {
    let settled = false;
    let latestSnapshot = null;
    let unsubscribe = () => {};

    if (typeof EventSource !== 'undefined') {
      unsubscribe = this.subscribeToAuditProgress(
        id,
        (snapshot) => {
          latestSnapshot = snapshot;
          if (onProgress) onProgress({ id, progress: snapshot, sites: Object.values(snapshot.sites || {}) }, snapshot);
          if (snapshot.outcome === 'completed' || snapshot.outcome === 'partially_completed' || snapshot.outcome === 'failed') {
            settled = true;
          }
        },
        () => {
          // Allow polling loop below to recover seamlessly if SSE drops
        }
      );
    }

    try {
      const maxPolls = 450; // up to ~11 min fallback
      for (let i = 0; i < maxPolls; i += 1) {
        if (settled) {
          const finalRes = await this.getAudit(id);
          return { audit: finalRes?.audit || finalRes };
        }

        await sleep(latestSnapshot ? 1500 : 1000);

        if (settled) {
          const finalRes = await this.getAudit(id);
          return { audit: finalRes?.audit || finalRes };
        }

        // Periodic authoritative DB check in case SSE wasn't connected or finished between frames
        const res = await this.getAudit(id);
        const audit = res?.audit || res;
        if (onProgress) onProgress(audit, audit?.progress || latestSnapshot);
        if (!activeStates.includes(audit?.status)) {
          return { audit };
        }
      }
      throw new Error('Audit timed out while waiting for completion.');
    } finally {
      unsubscribe();
    }
  },

  async captureScreenshots(id, onProgress) {
    const { data } = await apiClient.post(`/audits/${id}/capture`);
    if (data?.async || data?.audit?.status === 'capturing') {
      return this.pollAuditUntilSettled(id, ['capturing'], onProgress);
    }
    return data;
  },

  async runAnalysis(id, onProgress, evaluationConfig, options = {}) {
    const payload = {};
    if (evaluationConfig) payload.evaluationConfig = evaluationConfig;
    if (options?.forceRefresh) payload.forceRefresh = true;
    const { data } = await apiClient.post(`/audits/${id}/analyze`, payload);
    if (data?.async || data?.audit?.status === 'analyzing') {
      return this.pollAuditUntilSettled(id, ['analyzing'], onProgress);
    }
    return data;
  },

  async retryFailed(id, onProgress) {
    const { data } = await apiClient.post(`/audits/${id}/retry-failed`);
    if (data?.async || data?.audit?.status === 'analyzing') {
      return this.pollAuditUntilSettled(id, ['analyzing'], onProgress);
    }
    return data;
  },

  async getComparison(id) {
    const { data } = await apiClient.get(`/audits/${id}/compare`);
    return data;
  },

  async runScreenshotComparison(id) {
    const { data } = await apiClient.post(`/audits/${id}/screenshot-comparison`);
    return data;
  },

  async generateRedesign(id, slot, payload) {
    const { data } = await apiClient.post(`/audits/${id}/sites/${slot}/redesign`, payload);
    return data;
  },

  async getLeaderboard() {
    const { data } = await apiClient.get('/audits/leaderboard');
    return data;
  },

  async getReport(id) {
    const { data } = await apiClient.get(`/audits/${id}/report`);
    return data;
  },

  getPdfDownloadUrl(id) {
    return `${getBaseUrl()}/audits/${id}/report?format=pdf`;
  },
};
