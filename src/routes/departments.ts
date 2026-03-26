import { Router } from 'express';
import { authenticate, authorize } from '../middleware/auth';
import { validate } from '../middleware/validate';
import {
  listDepartments,
  getDepartment,
  createDepartment,
  updateDepartment,
  deleteDepartment,
  createDepartmentSchema,
  updateDepartmentSchema,
} from '../controllers/departmentController';

const router = Router();

router.use(authenticate);

router.get('/', listDepartments);
router.get('/:id', getDepartment);
router.post('/', authorize('SUPER_ADMIN', 'ADMIN'), validate(createDepartmentSchema), createDepartment);
router.put('/:id', authorize('SUPER_ADMIN', 'ADMIN'), validate(updateDepartmentSchema), updateDepartment);
router.delete('/:id', authorize('SUPER_ADMIN', 'ADMIN'), deleteDepartment);

export default router;
