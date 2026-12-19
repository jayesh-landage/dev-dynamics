import { Router } from 'express';
import * as authController from '../controllers/auth.controller.js';
import { authenticate } from '../middleware/auth.middleware.js';
import { csrfProtectCookieEndpoint } from '../middleware/csrf.middleware.js';
import { authRateLimiter, refreshRateLimiter } from '../middleware/rateLimit.middleware.js';
import { validate } from '../middleware/validate.middleware.js';
import { loginSchema, registerSchema } from '../validators/auth.validator.js';

const router = Router();

router.post('/register', authRateLimiter, validate(registerSchema), authController.register);
router.post('/login', authRateLimiter, validate(loginSchema), authController.login);
router.post('/refresh', refreshRateLimiter, csrfProtectCookieEndpoint, authController.refresh);
router.post('/logout', csrfProtectCookieEndpoint, authController.logout);
router.get('/me', authenticate, authController.me);

export default router;

