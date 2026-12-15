import { useCallback, useEffect, useState } from 'react';
import { auditsApi } from '../api/auditsApi';

export function useAuditDetail(auditId) {
  const [audit, setAudit] = useState(null);
  const [loading, setLoading] = useState(true);
  const [actionLoading, setActionLoading] = useState(false);
  const [error, setError] = useState(null);

  const loadAudit = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      if (auditId) {
        const data = await auditsApi.getAudit(auditId);
        setAudit(data.audit || data);
      } else {
        const list = await auditsApi.listAudits();
        const latest = Array.isArray(list?.audits) ? list.audits[0] || null : null;
        setAudit(latest);
      }
    } catch (err) {
      setError(err.message);
      setAudit(null);
    } finally {
      setLoading(false);
    }
  }, [auditId]);

  useEffect(() => {
    loadAudit();
  }, [loadAudit]);

  const triggerCapture = useCallback(async () => {
    const targetId = audit?.id || auditId;
    if (!targetId) return;
    setActionLoading(true);
    setError(null);
    try {
      const res = await auditsApi.captureScreenshots(targetId, (progressAudit) => {
        if (progressAudit) setAudit(progressAudit);
      });
      setAudit(res.audit || res);
      return res;
    } catch (err) {
      setError(err.message);
      throw err;
    } finally {
      setActionLoading(false);
    }
  }, [audit?.id, auditId]);

  const triggerAnalysis = useCallback(async (options = {}) => {
    const targetId = audit?.id || auditId;
    if (!targetId) return;
    setActionLoading(true);
    setError(null);
    try {
      const res = await auditsApi.runAnalysis(
        targetId,
        (progressAudit) => {
          if (progressAudit) setAudit(progressAudit);
        },
        null,
        options
      );
      setAudit(res.audit || res);
      return res;
    } catch (err) {
      setError(err.message);
      throw err;
    } finally {
      setActionLoading(false);
    }
  }, [audit?.id, auditId]);

  return {
    audit,
    loading,
    actionLoading,
    error,
    reload: loadAudit,
    triggerCapture,
    triggerAnalysis,
  };
}
