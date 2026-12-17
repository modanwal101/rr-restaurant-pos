import { Router } from 'express';
import { protect, requireRole } from '../middlewares/auth.middleware';
import {
  generateBill,
  settleBill,
  voidBill,
  getBillsAndSummary,
} from '../controllers/bill.controller';

const router = Router();

router.use(protect);

router.get('/', getBillsAndSummary);
router.post('/generate', generateBill);
router.post('/:id/settle', settleBill);
router.patch('/:id/void', requireRole('owner', 'cashier'), voidBill);

export default router;