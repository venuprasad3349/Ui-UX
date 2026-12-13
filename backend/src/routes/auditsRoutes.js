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
} from '../controllers/auditsController.js';

const router = Router();

router.get('/', listAudits);
router.post('/', createAudit);
router.post('/compare-selected', compareSelectedAudits);
router.get('/:id', getAudit);
router.delete('/:id', deleteAudit);
router.post('/:id/capture', captureAuditScreenshots);
router.post('/:id/analyze', analyzeAudit);
router.get('/:id/compare', compareAudit);
router.get('/:id/report', getAuditReport);

export default router;
