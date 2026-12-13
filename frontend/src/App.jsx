import React from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { AppShell } from './components/layout/AppShell';
import { DashboardPage } from './pages/DashboardPage';
import { NewAuditPage } from './pages/NewAuditPage';
import { ScreenshotsPage } from './pages/ScreenshotsPage';
import { AnalysisPage } from './pages/AnalysisPage';
import { ComparisonPage } from './pages/ComparisonPage';
import { ReportPage } from './pages/ReportPage';

function WithShell({ children }) {
  return <AppShell>{children}</AppShell>;
}

export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<WithShell><DashboardPage /></WithShell>} />
        <Route path="/new" element={<WithShell><NewAuditPage /></WithShell>} />
        <Route path="/screenshots" element={<WithShell><ScreenshotsPage /></WithShell>} />
        <Route path="/analysis" element={<WithShell><AnalysisPage /></WithShell>} />
        <Route path="/compare" element={<WithShell><ComparisonPage /></WithShell>} />
        <Route path="/report" element={<WithShell><ReportPage /></WithShell>} />
        <Route path="/audits/:id/screenshots" element={<WithShell><ScreenshotsPage /></WithShell>} />
        <Route path="/audits/:id/analysis" element={<WithShell><AnalysisPage /></WithShell>} />
        <Route path="/audits/:id/compare" element={<WithShell><ComparisonPage /></WithShell>} />
        <Route path="/audits/:id/report" element={<WithShell><ReportPage /></WithShell>} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </BrowserRouter>
  );
}
