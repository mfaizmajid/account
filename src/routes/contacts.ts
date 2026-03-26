import { Router } from 'express';
import { authenticate, allow } from '../middleware/auth';
import { validate } from '../middleware/validate';
import {
  listContacts, getContact, createContact, updateContact,
  deleteContact, getContactStatement, contactSchema, updateContactSchema,
} from '../controllers/contactController';

const router = Router();
router.use(authenticate);

router.get('/',                listContacts);
router.get('/:id',             getContact);
router.get('/:id/statement',   getContactStatement);
router.post('/',               allow('OWNER', 'ACCOUNTANT', 'MANAGER'), validate(contactSchema), createContact);
router.put('/:id',             allow('OWNER', 'ACCOUNTANT', 'MANAGER'), validate(updateContactSchema), updateContact);
router.delete('/:id',          allow('OWNER', 'ACCOUNTANT'), deleteContact);

export default router;
