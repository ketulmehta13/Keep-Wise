import type { Request, Response } from 'express';
import * as service from './collections.service';
import type { CreateCollectionInput, UpdateCollectionInput } from './collections.schema';

type IdParams = { id: string };

export async function list(req: Request, res: Response) {
  res.json({ collections: await service.listCollections(req.user!.id) });
}

export async function create(req: Request<Record<string, string>, unknown, CreateCollectionInput>, res: Response) {
  res.status(201).json({ collection: await service.createCollection(req.user!.id, req.body) });
}

export async function get(req: Request<IdParams>, res: Response) {
  res.json({ collection: await service.getCollection(req.user!.id, req.params.id) });
}

export async function update(req: Request<IdParams, unknown, UpdateCollectionInput>, res: Response) {
  res.json({ collection: await service.updateCollection(req.user!.id, req.params.id, req.body) });
}

export async function remove(req: Request<IdParams>, res: Response) {
  await service.deleteCollection(req.user!.id, req.params.id);
  res.status(204).end();
}
