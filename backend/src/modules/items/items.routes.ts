import { Router } from 'express';
import * as ctrl from './items.controller';
import { requireAuth } from '../../middleware/auth';
import { validate } from '../../middleware/validate';
import { singleFileUpload } from '../../middleware/upload';
import { idParams } from '../../utils/objectId';
import { bulkSchema, createItemSchema, listItemsQuery, updateItemSchema } from './items.schema';

export const itemsRouter = Router();

itemsRouter.use(requireAuth);

itemsRouter.get('/', validate({ query: listItemsQuery }), ctrl.list);
itemsRouter.post('/', validate({ body: createItemSchema }), ctrl.create);
itemsRouter.post('/upload', singleFileUpload, ctrl.upload);
itemsRouter.post('/bulk', validate({ body: bulkSchema }), ctrl.bulk);
itemsRouter.get('/counts', ctrl.counts);

itemsRouter.get('/:id', validate({ params: idParams }), ctrl.get);
itemsRouter.patch('/:id', validate({ params: idParams, body: updateItemSchema }), ctrl.update);
itemsRouter.delete('/:id', validate({ params: idParams }), ctrl.remove);
itemsRouter.post('/:id/reprocess', validate({ params: idParams }), ctrl.reprocess);
