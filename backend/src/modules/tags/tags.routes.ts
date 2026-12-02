import { Router } from 'express';
import * as ctrl from './tags.controller';
import { requireAuth } from '../../middleware/auth';
import { validate } from '../../middleware/validate';
import { tagNameParams, updateTagSchema } from './tags.schema';

export const tagsRouter = Router();

tagsRouter.use(requireAuth);
tagsRouter.get('/', ctrl.list);
tagsRouter.patch('/:name', validate({ params: tagNameParams, body: updateTagSchema }), ctrl.update);
tagsRouter.delete('/:name', validate({ params: tagNameParams }), ctrl.remove);
