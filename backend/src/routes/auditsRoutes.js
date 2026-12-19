import { Router } from 'express';
import {
  listAudits,
  createAudit,
  getAudit,
  deleteAudit,
  compareSelectedAudits,
  captureAuditScreenshots,
  analyzeAudit,
  compareAudit,
  getAuditReport,
  getDeveloperLeaderboard,
  runAuditScreenshotComparison,
  generateSiteRedesign,
  getAuditProgressSnapshot,
  streamAuditEvents,
  retryFailedAudit,
} from '../controllers/auditsController.js';

const router = Router();

router.get('/', listAudits);
router.get('/leaderboard', getDeveloperLeaderboard);
router.post('/', createAudit);
router.post('/compare-selected', compareSelectedAudits);
router.get('/:id', getAudit);
router.get('/:id/progress', getAuditProgressSnapshot);
router.get('/:id/events', streamAuditEvents);
router.delete('/:id', deleteAudit);
router.post('/:id/capture', captureAuditScreenshots);
router.post('/:id/analyze', analyzeAudit);
router.post('/:id/retry-failed', retryFailedAudit);
router.post('/:id/screenshot-comparison', runAuditScreenshotComparison);
router.post('/:id/sites/:slot/redesign', generateSiteRedesign);
router.get('/:id/compare', compareAudit);
router.get('/:id/report', getAuditReport);

export default router;
