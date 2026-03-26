import { Router } from 'express';
import { authenticate, authorize } from '../middleware/auth';
import { validate } from '../middleware/validate';
import {
  getCompany,
  updateCompany,
  getCompanyStats,
  listAllCompanies,
  updateCompanySchema,
} from '../controllers/companyController';

const router = Router();

router.use(authenticate);

router.get('/all', authorize('SUPER_ADMIN'), listAllCompanies);
router.get('/stats', authorize('SUPER_ADMIN', 'ADMIN'), getCompanyStats);
router.get('/', authorize('SUPER_ADMIN', 'ADMIN', 'MANAGER', 'EMPLOYEE'), getCompany);
router.put('/', authorize('SUPER_ADMIN', 'ADMIN'), validate(updateCompanySchema), updateCompany);

export default router;
