import { Router } from 'express';
import { protect } from '../middlewares/auth.middleware';
import { getActiveKOTs, updateKOTStatus, createStaffOrder } from '../controllers/order.controller';

const router = Router();

router.use(protect);

router.get('/kots', getActiveKOTs);
router.patch('/kots/:id/status', updateKOTStatus);
router.post('/staff-order', createStaffOrder);

export default router;