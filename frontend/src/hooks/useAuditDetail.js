import { useCallback, useEffect, useState } from 'react';
import { auditsApi } from '../api/auditsApi';

export function useAuditDetail(auditId) {
  const [audit, setAudit] = useState(null);
  const [progress, setProgress] = useState(null);
  const [sseConnected, setSseConnected] = useState(false);
  const [loading, setLoading] = useState(true);
  const [actionLoading, setActionLoading] = useState(false);
  const [error, setError] = useState(null);

  const loadAudit = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      if (auditId) {
        const data = await auditsApi.getAudit(auditId);
        const loaded = data.audit || data;
        setAudit(loaded);
        if (loaded?.progress) setProgress(loaded.progress);
      } else {
        const list = await auditsApi.listAudits();
        const latest = Array.isArray(list?.audits) ? list.audits[0] || null : null;
        setAudit(latest);
        if (latest?.progress) setProgress(latest.progress);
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

  // Automatic SSE stream + recovery if user navigates back while an audit is still running
  useEffect(() => {
    const targetId = audit?.id;
    const isActive = audit?.status === 'capturing' || audit?.status === 'analyzing';
    if (!targetId || !isActive || actionLoading) {
      setSseConnected(false);
      return undefined;
    }

    setSseConnected(true);
    const unsub = auditsApi.subscribeToAuditProgress(
      targetId,
      (snapshot) => {
        setProgress(snapshot);
        if (snapshot.outcome === 'completed' || snapshot.outcome === 'partially_completed' || snapshot.outcome === 'failed') {
          setSseConnected(false);
          loadAudit();
        }
      },
      () => {
        setSseConnected(false);
      }
    );

    const recoveryTimer = setInterval(() => {
      loadAudit();
    }, 5000);

    return () => {
      unsub();
      clearInterval(recoveryTimer);
      setSseConnected(false);
    };
  }, [audit?.id, audit?.status, actionLoading, loadAudit]);

  const triggerCapture = useCallback(async () => {
    const targetId = audit?.id || auditId;
    if (!targetId) return;
    setActionLoading(true);
    setError(null);
    setSseConnected(true);
    try {
      const res = await auditsApi.captureScreenshots(targetId, (progressAudit, snapshot) => {
        if (snapshot) setProgress(snapshot);
        if (progressAudit?.sites) {
          setAudit((prev) => ({ ...(prev || {}), ...progressAudit }));
        }
      });
      const finalAudit = res.audit || res;
      setAudit(finalAudit);
      if (finalAudit?.progress) setProgress(finalAudit.progress);
      return res;
    } catch (err) {
      setError(err.message);
      throw err;
    } finally {
      setActionLoading(false);
      setSseConnected(false);
    }
  }, [audit?.id, auditId]);

  const triggerAnalysis = useCallback(
    async (options = {}) => {
      const targetId = audit?.id || auditId;
      if (!targetId) return;
      setActionLoading(true);
      setError(null);
      setSseConnected(true);
      try {
        const res = await auditsApi.runAnalysis(
          targetId,
          (progressAudit, snapshot) => {
            if (snapshot) setProgress(snapshot);
            if (progressAudit?.sites) {
              setAudit((prev) => ({ ...(prev || {}), ...progressAudit }));
            }
          },
          null,
          options
        );
        const finalAudit = res.audit || res;
        setAudit(finalAudit);
        if (finalAudit?.progress) setProgress(finalAudit.progress);
        return res;
      } catch (err) {
        setError(err.message);
        throw err;
      } finally {
        setActionLoading(false);
        setSseConnected(false);
      }
    },
    [audit?.id, auditId]
  );

  const triggerRetryFailed = useCallback(async () => {
    const targetId = audit?.id || auditId;
    if (!targetId) return;
    setActionLoading(true);
    setError(null);
    setSseConnected(true);
    try {
      const res = await auditsApi.retryFailed(targetId, (progressAudit, snapshot) => {
        if (snapshot) setProgress(snapshot);
        if (progressAudit?.sites) {
          setAudit((prev) => ({ ...(prev || {}), ...progressAudit }));
        }
      });
      const finalAudit = res.audit || res;
      setAudit(finalAudit);
      if (finalAudit?.progress) setProgress(finalAudit.progress);
      return res;
    } catch (err) {
      setError(err.message);
      throw err;
    } finally {
      setActionLoading(false);
      setSseConnected(false);
    }
  }, [audit?.id, auditId]);

  return {
    audit,
    progress,
    sseConnected,
    loading,
    actionLoading,
    error,
    reload: loadAudit,
    triggerCapture,
    triggerAnalysis,
    triggerRetryFailed,
  };
}
