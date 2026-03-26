import { Router, Request, Response, NextFunction } from 'express';
import { authenticate } from '../middleware/auth';
import { validate } from '../middleware/validate';
import { uploadAvatar as uploadMiddleware } from '../middleware/upload';
import {
  getProfile,
  updateProfile,
  uploadAvatar,
  deleteAvatar,
  getActivity,
  getSessions,
  revokeSession,
  revokeAllSessions,
  updateProfileSchema,
} from '../controllers/profileController';
import { sendError } from '../utils/response';

const router = Router();

router.use(authenticate);

router.get('/', getProfile);
router.put('/', validate(updateProfileSchema), updateProfile);
router.post('/avatar', (req: Request, res: Response, next: NextFunction) => {
  uploadMiddleware(req, res, (err) => {
    if (err) {
      sendError(res, err.message, 400);
      return;
    }
    next();
  });
}, uploadAvatar);
router.delete('/avatar', deleteAvatar);
router.get('/activity', getActivity);
router.get('/sessions', getSessions);
router.delete('/sessions/all', revokeAllSessions);
router.delete('/sessions/:id', revokeSession);

export default router;
