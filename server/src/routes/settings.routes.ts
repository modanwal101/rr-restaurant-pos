import { Router } from 'express';
import { protect, requireRole } from '../middlewares/auth.middleware';
import {
  getSettings,
  updateSettings,
  getStaffMembers,
  createStaffMember,
  deleteStaffMember,
  getAuditLogs,
  getCustomers,
} from '../controllers/settings.controller';

const router = Router();

router.use(protect);

router.get('/', requireRole('owner', 'cashier'), getSettings);
router.put('/', requireRole('owner'), updateSettings);

router.get('/staff', requireRole('owner'), getStaffMembers);
router.post('/staff', requireRole('owner'), createStaffMember);
router.delete('/staff/:id', requireRole('owner'), deleteStaffMember);

router.get('/audit-logs', requireRole('owner'), getAuditLogs);
router.get('/customers', requireRole('owner', 'cashier'), getCustomers);

export default router;