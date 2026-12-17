import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import * as userController from '../controllers/user.controller.js';
import { authenticate } from '../middleware/auth.middleware.js';
import { validate } from '../middleware/validate.middleware.js';
import {
  changePasswordSchema,
  deleteAccountSchema,
  favoriteParamSchema,
  updateProfileSchema,
} from '../validators/user.validator.js';

const router = Router();

const sensitiveAccountLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 5,
  keyGenerator: (req) => `acct:${req.user?._id?.toString() || req.ip}`,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    message: 'Too many account security requests. Please try again later.',
  },
});

router.use(authenticate);

router.put('/me/favorites/:roomId', validate(favoriteParamSchema), userController.addFavorite);
router.delete('/me/favorites/:roomId', validate(favoriteParamSchema), userController.removeFavorite);
router.patch('/me', validate(updateProfileSchema), userController.updateProfile);
router.post(
  '/me/password',
  sensitiveAccountLimiter,
  validate(changePasswordSchema),
  userController.changePassword
);
router.post('/me/logout-others', userController.logoutOtherSessions);
router.delete(
  '/me',
  sensitiveAccountLimiter,
  validate(deleteAccountSchema),
  userController.deleteAccount
);

export default router;
