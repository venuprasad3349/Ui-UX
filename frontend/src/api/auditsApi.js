import { apiClient } from './client';

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export const auditsApi = {
  async listAudits() {
    const { data } = await apiClient.get('/audits');
    return data;
  },

  async getAudit(id) {
    const { data } = await apiClient.get(`/audits/${id}`);
    return data;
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
    const maxPolls = 450; // up to ~11.25 minutes at 1.5s intervals
    for (let i = 0; i < maxPolls; i += 1) {
      await sleep(1500);
      const res = await this.getAudit(id);
      const audit = res?.audit || res;
      if (onProgress) onProgress(audit);
      if (!activeStates.includes(audit?.status)) {
        return { audit };
      }
    }
    throw new Error('Audit timed out while waiting for completion.');
  },

  async captureScreenshots(id, onProgress) {
    const { data } = await apiClient.post(`/audits/${id}/capture`);
    if (data?.async || data?.audit?.status === 'capturing') {
      return this.pollAuditUntilSettled(id, ['capturing'], onProgress);
    }
    return data;
  },

  async runAnalysis(id, onProgress, evaluationConfig) {
    const payload = evaluationConfig ? { evaluationConfig } : {};
    const { data } = await apiClient.post(`/audits/${id}/analyze`, payload);
    if (data?.async || data?.audit?.status === 'analyzing') {
      return this.pollAuditUntilSettled(id, ['analyzing'], onProgress);
    }
    return data;
  },

  async getComparison(id) {
    const { data } = await apiClient.get(`/audits/${id}/compare`);
    return data;
  },

  async getReport(id) {
    const { data } = await apiClient.get(`/audits/${id}/report`);
    return data;
  },

  getPdfDownloadUrl(id) {
    const base = import.meta.env.VITE_API_BASE_URL || '/api';
    return `${base}/audits/${id}/report?format=pdf`;
  },
};
