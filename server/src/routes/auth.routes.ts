import { Router } from 'express';
import { registerRestaurant, loginUser } from '../controllers/auth.controller';

const router = Router();

router.post('/register', registerRestaurant);
router.post('/login', loginUser);

export default router;