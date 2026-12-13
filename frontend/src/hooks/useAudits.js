import { useCallback, useEffect, useMemo, useState } from 'react';
import { auditsApi } from '../api/auditsApi';

export function useAudits() {
  const [audits, setAudits] = useState([]);
  const [loading, setLoading] = useState(true);
  const [backendConnected, setBackendConnected] = useState(false);
  const [error, setError] = useState(null);

  const refresh = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const response = await auditsApi.listAudits();
      const liveAudits = Array.isArray(response?.audits) ? response.audits : [];
      setBackendConnected(true);
      setAudits(liveAudits);
    } catch (err) {
      setBackendConnected(false);
      setError(err.message);
      setAudits([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh]);

  const stats = useMemo(() => {
    const completed = audits.filter((a) => a.status === 'completed');

    let totalSites = 0;
    let totalScoreSum = 0;
    let scoredSitesCount = 0;
    let bestSite = null;

    for (const audit of audits) {
      const sites = audit.sites || [];
      totalSites += sites.length;
      for (const site of sites) {
        const overall = site?.scores?.overall;
        if (typeof overall === 'number' && site.status === 'completed') {
          totalScoreSum += overall;
          scoredSitesCount += 1;
          if (!bestSite || overall > bestSite.overall) {
            bestSite = {
              developerLabel: site.developerLabel,
              url: site.url,
              overall,
              auditId: audit.id,
            };
          }
        }
      }
    }

    return {
      totalWebsitesAnalyzed: totalSites,
      totalComparisonReports: completed.length,
      bestPerformingWebsite: bestSite,
      averageUiUxScore: scoredSitesCount > 0 ? Math.round((totalScoreSum / scoredSitesCount) * 10) / 10 : 0,
      hasLiveAudits: audits.length > 0,
    };
  }, [audits]);

  return { audits, stats, loading, backendConnected, error, refresh };
}
