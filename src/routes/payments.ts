import { Router } from 'express';
import { authenticate, allow } from '../middleware/auth';
import { validate } from '../middleware/validate';
import { listPayments, getPayment, createPayment, deletePayment, paymentSchema } from '../controllers/paymentController';

const router = Router();
router.use(authenticate);

router.get('/',       listPayments);
router.get('/:id',    getPayment);
router.post('/',      allow('OWNER', 'ACCOUNTANT'), validate(paymentSchema), createPayment);
router.delete('/:id', allow('OWNER', 'ACCOUNTANT'), deletePayment);

export default router;
