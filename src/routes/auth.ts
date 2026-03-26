import { Router } from 'express';
import { validate } from '../middleware/validate';
import { authenticate } from '../middleware/auth';
import { authLimiter } from '../middleware/rateLimiter';
import { login, refresh, getMe, changePassword, loginSchema, changePasswordSchema } from '../controllers/authController';

const router = Router();

router.post('/login',           authLimiter, validate(loginSchema), login);
router.post('/refresh',         refresh);
router.get('/me',               authenticate, getMe);
router.post('/change-password', authenticate, validate(changePasswordSchema), changePassword);

export default router;
