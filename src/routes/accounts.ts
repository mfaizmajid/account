import { Router } from 'express';
import { authenticate, allow } from '../middleware/auth';
import { validate } from '../middleware/validate';
import {
  listAccounts, listAccountsFlat, getAccount, createAccount,
  updateAccount, deleteAccount, getAccountLedger,
  accountSchema, updateAccountSchema,
} from '../controllers/accountController';

const router = Router();
router.use(authenticate);

router.get('/flat',      listAccountsFlat);
router.get('/',          listAccounts);
router.get('/:id',       getAccount);
router.get('/:id/ledger', getAccountLedger);
router.post('/',         allow('OWNER', 'ACCOUNTANT'), validate(accountSchema), createAccount);
router.put('/:id',       allow('OWNER', 'ACCOUNTANT'), validate(updateAccountSchema), updateAccount);
router.delete('/:id',    allow('OWNER', 'ACCOUNTANT'), deleteAccount);

export default router;
