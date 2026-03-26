import { Router } from 'express';
import { authenticate, allow } from '../middleware/auth';
import { validate } from '../middleware/validate';
import {
  listInvoices, getInvoice, createInvoice, updateInvoice,
  sendInvoice, voidInvoice, deleteInvoice,
  invoiceSchema, updateInvoiceSchema,
} from '../controllers/invoiceController';

const router = Router();
router.use(authenticate);

router.get('/',        listInvoices);
router.get('/:id',     getInvoice);
router.post('/',       allow('OWNER', 'ACCOUNTANT', 'MANAGER'), validate(invoiceSchema), createInvoice);
router.put('/:id',     allow('OWNER', 'ACCOUNTANT', 'MANAGER'), validate(updateInvoiceSchema), updateInvoice);
router.patch('/:id/send',  allow('OWNER', 'ACCOUNTANT'), sendInvoice);
router.patch('/:id/void',  allow('OWNER', 'ACCOUNTANT'), voidInvoice);
router.delete('/:id',      allow('OWNER', 'ACCOUNTANT'), deleteInvoice);

export default router;
