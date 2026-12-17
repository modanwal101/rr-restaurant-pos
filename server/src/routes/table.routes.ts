import { Router } from 'express';
import { protect, requireRole } from '../middlewares/auth.middleware';
import { getTables, bulkCreateTables, deleteTable } from '../controllers/table.controller';

const router = Router();

router.use(protect);

router.get('/', getTables);
router.post('/bulk', requireRole('owner'), bulkCreateTables);
router.delete('/:id', requireRole('owner'), deleteTable);

export default router;