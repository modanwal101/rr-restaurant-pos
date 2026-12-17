import { Router } from 'express';
import { protect, requireRole } from '../middlewares/auth.middleware';
import {
  getMenuItems,
  createMenuItem,
  updateMenuItem,
  toggleItemAvailability,
  deleteMenuItem,
} from '../controllers/menu.controller';

const router = Router();

router.use(protect);

router.get('/', getMenuItems);
router.post('/', requireRole('owner'), createMenuItem);
router.put('/:id', requireRole('owner'), updateMenuItem);
router.patch('/:id/toggle', requireRole('owner', 'cashier'), toggleItemAvailability);
router.delete('/:id', requireRole('owner'), deleteMenuItem);

export default router;