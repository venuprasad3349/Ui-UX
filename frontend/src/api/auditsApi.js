import { apiClient } from './client';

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

  async captureScreenshots(id) {
    const { data } = await apiClient.post(`/audits/${id}/capture`);
    return data;
  },

  async runAnalysis(id) {
    const { data } = await apiClient.post(`/audits/${id}/analyze`);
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

