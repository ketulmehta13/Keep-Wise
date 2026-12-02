import { Router } from 'express';
import * as ctrl from './collections.controller';
import { requireAuth } from '../../middleware/auth';
import { validate } from '../../middleware/validate';
import { idParams } from '../../utils/objectId';
import { createCollectionSchema, updateCollectionSchema } from './collections.schema';

export const collectionsRouter = Router();

collectionsRouter.use(requireAuth);
collectionsRouter.get('/', ctrl.list);
collectionsRouter.post('/', validate({ body: createCollectionSchema }), ctrl.create);
collectionsRouter.get('/:id', validate({ params: idParams }), ctrl.get);
collectionsRouter.patch('/:id', validate({ params: idParams, body: updateCollectionSchema }), ctrl.update);
collectionsRouter.delete('/:id', validate({ params: idParams }), ctrl.remove);
