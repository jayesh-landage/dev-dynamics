import { Router } from 'express';
import * as activityController from '../controllers/activity.controller.js';
import { validate } from '../middleware/validate.middleware.js';
import { listActivitySchema } from '../validators/activity.validator.js';

const router = Router({ mergeParams: true });

router.get('/', validate(listActivitySchema), activityController.listActivity);

export default router;
