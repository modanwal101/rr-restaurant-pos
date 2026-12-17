import { Router } from 'express';
import {
  getPublicMenuAndSession,
  placeCustomerOrder,
  callWaiter,
} from '../controllers/public.controller';
import { getPublicSessionBill } from '../controllers/bill.controller';

const router = Router();

router.get('/:slug', getPublicMenuAndSession);
router.post('/:slug/order', placeCustomerOrder);
router.post('/:slug/call-waiter', callWaiter);
router.get('/:slug/session/:sessionId/bill', getPublicSessionBill);

export default router;