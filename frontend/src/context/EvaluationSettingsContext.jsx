import React, { createContext, useContext, useEffect, useMemo, useState } from 'react';

const STORAGE_KEY = 'designrank-eval-settings-v1';

export const ALL_EVALUATION_PARAMETERS = [
  { key: 'visualDesign', overallKey: 'visualDesign', label: 'Visual Design & Creativity', shortLabel: 'Visual', defaultWeight: 20 },
  { key: 'ux', overallKey: 'userExperience', label: 'User Experience (UX)', shortLabel: 'UX', defaultWeight: 20 },
  { key: 'layout', overallKey: 'layoutConsistency', label: 'Layout & Consistency', shortLabel: 'Layout', defaultWeight: 10 },
  { key: 'responsiveness', overallKey: 'responsiveness', label: 'Responsive Design', shortLabel: 'Responsive', defaultWeight: 15 },
  { key: 'functionality', overallKey: 'navigationFunctionality', label: 'Navigation & Functionality', shortLabel: 'Functionality', defaultWeight: 10 },
  { key: 'accessibility', overallKey: 'accessibility', label: 'Accessibility', shortLabel: 'Accessibility', defaultWeight: 10 },
  { key: 'performance', overallKey: 'performance', label: 'Performance & Loading Speed', shortLabel: 'Performance', defaultWeight: 10 },
  { key: 'stability', overallKey: 'stability', label: 'Technical Stability', shortLabel: 'Stability', defaultWeight: 5 },
];

const DEFAULT_STATE = {
  parameters: Object.fromEntries(
    ALL_EVALUATION_PARAMETERS.map((p) => [p.key, { enabled: true, weight: p.defaultWeight }])
  ),
  desktopWeightPct: 40,
};

function loadInitialSettings() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_STATE;
    const parsed = JSON.parse(raw);
    const mergedParams = {};
    for (const p of ALL_EVALUATION_PARAMETERS) {
      const saved = parsed?.parameters?.[p.key];
      mergedParams[p.key] = {
        enabled: saved?.enabled !== undefined ? Boolean(saved.enabled) : true,
        weight:
          saved?.weight !== undefined && !Number.isNaN(Number(saved.weight))
            ? Math.max(0, Math.min(100, Number(saved.weight)))
            : p.defaultWeight,
      };
    }
    const anyEnabled = Object.values(mergedParams).some((x) => x.enabled);
    if (!anyEnabled) mergedParams.visualDesign.enabled = true;
    return {
      parameters: mergedParams,
      desktopWeightPct:
        parsed?.desktopWeightPct !== undefined
          ? Math.max(0, Math.min(100, Number(parsed.desktopWeightPct)))
          : 40,
    };
  } catch {
    return DEFAULT_STATE;
  }
}

const EvaluationSettingsContext = createContext(null);

export function EvaluationSettingsProvider({ children }) {
  const [settings, setSettings] = useState(loadInitialSettings);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
    } catch {
      // ignore storage quota errors
    }
  }, [settings]);

  const toggleParameter = (key) => {
    setSettings((prev) => {
      const enabledCount = Object.values(prev.parameters).filter((p) => p.enabled).length;
      const current = prev.parameters[key]?.enabled;
      if (current && enabledCount <= 1) return prev; // require at least 1 active parameter
      return {
        ...prev,
        parameters: {
          ...prev.parameters,
          [key]: { ...prev.parameters[key], enabled: !current },
        },
      };
    });
  };

  const setParameterWeight = (key, weight) => {
    const clamped = Math.max(0, Math.min(100, Number(weight) || 0));
    setSettings((prev) => ({
      ...prev,
      parameters: {
        ...prev.parameters,
        [key]: { ...prev.parameters[key], weight: clamped },
      },
    }));
  };

  const applyPreset = (keys) => {
    const targetSet = new Set(keys);
    setSettings((prev) => {
      const nextParams = {};
      for (const p of ALL_EVALUATION_PARAMETERS) {
        nextParams[p.key] = {
          ...prev.parameters[p.key],
          enabled: targetSet.has(p.key),
        };
      }
      return { ...prev, parameters: nextParams };
    });
  };

  const normalizeWeights = () => {
    setSettings((prev) => {
      const enabledKeys = ALL_EVALUATION_PARAMETERS.filter((p) => prev.parameters[p.key]?.enabled).map(
        (p) => p.key
      );
      const total = enabledKeys.reduce((sum, k) => sum + (prev.parameters[k]?.weight || 0), 0);
      const nextParams = { ...prev.parameters };
      if (total <= 0) {
        const even = Math.round(100 / enabledKeys.length);
        enabledKeys.forEach((k, idx) => {
          nextParams[k] = {
            ...nextParams[k],
            weight: idx === enabledKeys.length - 1 ? 100 - even * (enabledKeys.length - 1) : even,
          };
        });
      } else {
        let running = 0;
        enabledKeys.forEach((k, idx) => {
          const val =
            idx === enabledKeys.length - 1
              ? 100 - running
              : Math.round(((prev.parameters[k]?.weight || 0) / total) * 100);
          running += val;
          nextParams[k] = { ...nextParams[k], weight: Math.max(0, val) };
        });
      }
      return { ...prev, parameters: nextParams };
    });
  };

  const setDesktopWeightPct = (pct) => {
    setSettings((prev) => ({
      ...prev,
      desktopWeightPct: Math.max(0, Math.min(100, Number(pct) || 0)),
    }));
  };

  const resetDefaults = () => {
    setSettings(DEFAULT_STATE);
  };

  const applyCustomSettings = (nextSettings) => {
    setSettings(nextSettings);
  };

  const derived = useMemo(() => {
    const enabledList = ALL_EVALUATION_PARAMETERS.filter((p) => settings.parameters[p.key]?.enabled);
    const rawSum = enabledList.reduce((sum, p) => sum + (settings.parameters[p.key]?.weight || 0), 0);
    const weightedList =
      rawSum > 0 ? enabledList.filter((p) => (settings.parameters[p.key]?.weight || 0) > 0) : enabledList;

    const activeParameters = weightedList.map((p) => {
      const raw = settings.parameters[p.key]?.weight || 0;
      const pct = rawSum > 0 ? Math.round((raw / rawSum) * 1000) / 10 : Math.round((100 / weightedList.length) * 10) / 10;
      return {
        ...p,
        rawWeight: raw,
        percent: pct,
        weight: pct / 100,
      };
    });

    const evaluationConfig = {
      enabledParameters: weightedList.map((p) => p.key),
      parameterWeights: Object.fromEntries(weightedList.map((p) => [p.key, settings.parameters[p.key]?.weight || 0])),
      desktopWeight: settings.desktopWeightPct / 100,
      mobileWeight: (100 - settings.desktopWeightPct) / 100,
    };

    return {
      rawSum,
      enabledCount: weightedList.length,
      activeParameters,
      evaluationConfig,
    };
  }, [settings]);

  const value = {
    settings,
    ...derived,
    toggleParameter,
    setParameterWeight,
    applyPreset,
    normalizeWeights,
    setDesktopWeightPct,
    resetDefaults,
    applyCustomSettings,
  };

  return (
    <EvaluationSettingsContext.Provider value={value}>
      {children}
    </EvaluationSettingsContext.Provider>
  );
}

export function useEvaluationSettings() {
  const ctx = useContext(EvaluationSettingsContext);
  if (!ctx) {
    throw new Error('useEvaluationSettings must be used inside EvaluationSettingsProvider');
  }
  return ctx;
}

