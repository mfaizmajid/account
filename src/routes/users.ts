import { Router } from 'express';
import { authenticate, authorize } from '../middleware/auth';
import { validate } from '../middleware/validate';
import {
  listUsers,
  getUser,
  createUser,
  updateUser,
  deleteUser,
  updateUserStatus,
  updateUserRole,
  getUserAuditLogs,
  createUserSchema,
  updateUserSchema,
  updateStatusSchema,
  updateRoleSchema,
} from '../controllers/userController';

const router = Router();

router.use(authenticate);

router.get('/', authorize('SUPER_ADMIN', 'ADMIN', 'MANAGER'), listUsers);
router.post('/', authorize('SUPER_ADMIN', 'ADMIN'), validate(createUserSchema), createUser);
router.get('/:id', authorize('SUPER_ADMIN', 'ADMIN', 'MANAGER'), getUser);
router.put('/:id', authorize('SUPER_ADMIN', 'ADMIN'), validate(updateUserSchema), updateUser);
router.delete('/:id', authorize('SUPER_ADMIN', 'ADMIN'), deleteUser);
router.patch('/:id/status', authorize('SUPER_ADMIN', 'ADMIN'), validate(updateStatusSchema), updateUserStatus);
router.patch('/:id/role', authorize('SUPER_ADMIN', 'ADMIN'), validate(updateRoleSchema), updateUserRole);
router.get('/:id/audit-logs', authorize('SUPER_ADMIN', 'ADMIN'), getUserAuditLogs);

export default router;
