import { Router } from 'express';
import { authenticate, allow } from '../middleware/auth';
import { validate } from '../middleware/validate';
import { listItems, getItem, createItem, updateItem, deleteItem, itemSchema, updateItemSchema } from '../controllers/itemController';

const router = Router();
router.use(authenticate);

router.get('/',       listItems);
router.get('/:id',    getItem);
router.post('/',      allow('OWNER', 'ACCOUNTANT'), validate(itemSchema), createItem);
router.put('/:id',    allow('OWNER', 'ACCOUNTANT'), validate(updateItemSchema), updateItem);
router.delete('/:id', allow('OWNER', 'ACCOUNTANT'), deleteItem);

export default router;
