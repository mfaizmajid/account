import { Router } from 'express';
import { authenticate, allow } from '../middleware/auth';
import { validate } from '../middleware/validate';
import { listTaxRates, createTaxRate, updateTaxRate, deleteTaxRate, taxSchema } from '../controllers/taxRateController';

const router = Router();
router.use(authenticate);

router.get('/',       listTaxRates);
router.post('/',      allow('OWNER', 'ACCOUNTANT'), validate(taxSchema), createTaxRate);
router.put('/:id',    allow('OWNER', 'ACCOUNTANT'), validate(taxSchema.partial()), updateTaxRate);
router.delete('/:id', allow('OWNER', 'ACCOUNTANT'), deleteTaxRate);

export default router;
