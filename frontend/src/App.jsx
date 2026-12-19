import React from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { EvaluationSettingsProvider } from './context/EvaluationSettingsContext';
import { AppShell } from './components/layout/AppShell';
import { DashboardPage } from './pages/DashboardPage';
import { NewAuditPage } from './pages/NewAuditPage';
import { ScreenshotsPage } from './pages/ScreenshotsPage';
import { AnalysisPage } from './pages/AnalysisPage';
import { ComparisonPage } from './pages/ComparisonPage';
import { ReportPage } from './pages/ReportPage';
import { SettingsPage } from './pages/SettingsPage';
import { VisualIntelligencePage } from './pages/VisualIntelligencePage';
import { UxJourneyPage } from './pages/UxJourneyPage';
import { ResponsiveAnalysisPage } from './pages/ResponsiveAnalysisPage';
import { DesignDnaPage } from './pages/DesignDnaPage';
import { BugReportsPage } from './pages/BugReportsPage';
import { AccessibilityReportPage } from './pages/AccessibilityReportPage';
import { PerformanceReportPage } from './pages/PerformanceReportPage';
import { RecommendationsPage } from './pages/RecommendationsPage';
import { LeaderboardPage } from './pages/LeaderboardPage';
import { AuditHistoryPage } from './pages/AuditHistoryPage';

function WithShell({ children }) {
  return <AppShell>{children}</AppShell>;
}

export default function App() {
  return (
    <EvaluationSettingsProvider>
      <BrowserRouter>
        <Routes>
          <Route path="/" element={<WithShell><DashboardPage /></WithShell>} />
          <Route path="/new" element={<WithShell><NewAuditPage /></WithShell>} />
          <Route path="/leaderboard" element={<WithShell><LeaderboardPage /></WithShell>} />
          <Route path="/history" element={<WithShell><AuditHistoryPage /></WithShell>} />
          <Route path="/screenshots" element={<WithShell><ScreenshotsPage /></WithShell>} />
          <Route path="/analysis" element={<WithShell><AnalysisPage /></WithShell>} />
          <Route path="/compare" element={<WithShell><ComparisonPage /></WithShell>} />
          <Route path="/visual" element={<WithShell><VisualIntelligencePage /></WithShell>} />
          <Route path="/journeys" element={<WithShell><UxJourneyPage /></WithShell>} />
          <Route path="/responsive" element={<WithShell><ResponsiveAnalysisPage /></WithShell>} />
          <Route path="/design-dna" element={<WithShell><DesignDnaPage /></WithShell>} />
          <Route path="/bugs" element={<WithShell><BugReportsPage /></WithShell>} />
          <Route path="/accessibility" element={<WithShell><AccessibilityReportPage /></WithShell>} />
          <Route path="/performance" element={<WithShell><PerformanceReportPage /></WithShell>} />
          <Route path="/recommendations" element={<WithShell><RecommendationsPage /></WithShell>} />
          <Route path="/report" element={<WithShell><ReportPage /></WithShell>} />
          <Route path="/settings" element={<WithShell><SettingsPage /></WithShell>} />
          <Route path="/audits/:id/screenshots" element={<WithShell><ScreenshotsPage /></WithShell>} />
          <Route path="/audits/:id/analysis" element={<WithShell><AnalysisPage /></WithShell>} />
          <Route path="/audits/:id/compare" element={<WithShell><ComparisonPage /></WithShell>} />
          <Route path="/audits/:id/visual" element={<WithShell><VisualIntelligencePage /></WithShell>} />
          <Route path="/audits/:id/journeys" element={<WithShell><UxJourneyPage /></WithShell>} />
          <Route path="/audits/:id/responsive" element={<WithShell><ResponsiveAnalysisPage /></WithShell>} />
          <Route path="/audits/:id/design-dna" element={<WithShell><DesignDnaPage /></WithShell>} />
          <Route path="/audits/:id/bugs" element={<WithShell><BugReportsPage /></WithShell>} />
          <Route path="/audits/:id/accessibility" element={<WithShell><AccessibilityReportPage /></WithShell>} />
          <Route path="/audits/:id/performance" element={<WithShell><PerformanceReportPage /></WithShell>} />
          <Route path="/audits/:id/recommendations" element={<WithShell><RecommendationsPage /></WithShell>} />
          <Route path="/audits/:id/report" element={<WithShell><ReportPage /></WithShell>} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </BrowserRouter>
    </EvaluationSettingsProvider>
  );
}
