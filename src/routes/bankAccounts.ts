import { Router } from 'express';
import { authenticate, allow } from '../middleware/auth';
import { validate } from '../middleware/validate';
import {
  listBankAccounts, getBankAccount, createBankAccount,
  updateBankAccount, getBankTransactions,
  bankAccountSchema, updateBankSchema,
} from '../controllers/bankAccountController';

const router = Router();
router.use(authenticate);

router.get('/',                     listBankAccounts);
router.get('/:id',                  getBankAccount);
router.get('/:id/transactions',     getBankTransactions);
router.post('/',                    allow('OWNER', 'ACCOUNTANT'), validate(bankAccountSchema), createBankAccount);
router.put('/:id',                  allow('OWNER', 'ACCOUNTANT'), validate(updateBankSchema), updateBankAccount);

export default router;
