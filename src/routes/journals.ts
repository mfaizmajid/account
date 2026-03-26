import { Router } from 'express';
import { authenticate, allow } from '../middleware/auth';
import { validate } from '../middleware/validate';
import {
  listJournals, getJournal, createJournal, updateJournal,
  postJournal, deleteJournal, journalSchema,
} from '../controllers/journalController';

const router = Router();
router.use(authenticate);

router.get('/',              listJournals);
router.get('/:id',           getJournal);
router.post('/',             allow('OWNER', 'ACCOUNTANT'), validate(journalSchema), createJournal);
router.put('/:id',           allow('OWNER', 'ACCOUNTANT'), updateJournal);
router.patch('/:id/post',    allow('OWNER', 'ACCOUNTANT'), postJournal);
router.delete('/:id',        allow('OWNER', 'ACCOUNTANT'), deleteJournal);

export default router;
