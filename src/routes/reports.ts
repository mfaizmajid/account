import { Router } from 'express';
import { authenticate, allow } from '../middleware/auth';
import {
  trialBalance,
  incomeStatement,
  balanceSheet,
  generalLedger,
  arAging,
  apAging,
} from '../controllers/reportController';

const router = Router();
router.use(authenticate, allow('OWNER', 'ACCOUNTANT', 'MANAGER'));

router.get('/trial-balance',    trialBalance);
router.get('/income-statement', incomeStatement);
router.get('/balance-sheet',    balanceSheet);
router.get('/general-ledger',   generalLedger);
router.get('/ar-aging',         arAging);
router.get('/ap-aging',         apAging);

export default router;
