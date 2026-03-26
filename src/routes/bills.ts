import { Router } from 'express';
import { authenticate, allow } from '../middleware/auth';
import { validate } from '../middleware/validate';
import {
  listBills, getBill, createBill, updateBill,
  approveBill, voidBill, deleteBill,
  billSchema, updateBillSchema,
} from '../controllers/billController';

const router = Router();
router.use(authenticate);

router.get('/',       listBills);
router.get('/:id',    getBill);
router.post('/',      allow('OWNER', 'ACCOUNTANT', 'MANAGER'), validate(billSchema), createBill);
router.put('/:id',    allow('OWNER', 'ACCOUNTANT', 'MANAGER'), validate(updateBillSchema), updateBill);
router.patch('/:id/approve', allow('OWNER', 'ACCOUNTANT'), approveBill);
router.patch('/:id/void',    allow('OWNER', 'ACCOUNTANT'), voidBill);
router.delete('/:id',        allow('OWNER', 'ACCOUNTANT'), deleteBill);

export default router;
