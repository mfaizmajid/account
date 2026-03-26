import { Router } from 'express';
import { authenticate, allow } from '../middleware/auth';
import { validate } from '../middleware/validate';
import {
  getCompany, updateCompany, getCompanyUsers, createUser,
  updateCompanySchema, createUserSchema,
} from '../controllers/companyController';

const router = Router();
router.use(authenticate);

router.get('/',        getCompany);
router.put('/',        allow('OWNER', 'ACCOUNTANT'), validate(updateCompanySchema), updateCompany);
router.get('/users',   allow('OWNER', 'ACCOUNTANT'), getCompanyUsers);
router.post('/users',  allow('OWNER'), validate(createUserSchema), createUser);

export default router;
