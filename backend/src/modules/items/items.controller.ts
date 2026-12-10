import { listReminders } from '../reminders/reminders.service';
import type { Request, Response } from 'express';
import * as service from './items.service';
import {
  uploadFieldsSchema,
  type BulkInput,
  type CreateItemInput,
  type ListItemsQuery,
  type UpdateItemInput,
} from './items.schema';
import { ApiError } from '../../utils/ApiError';
import { findDuplicates } from '../discover/discover.service';

type IdParams = { id: string };
type NoParams = Record<string, string>;

export async function create(req: Request<NoParams, unknown, CreateItemInput>, res: Response) {
  const item = await service.createItem(req.user!.id, req.body);
  // Warn (don't block) when the same URL was saved before.
  const duplicates = item.url ? await findDuplicates(req.user!.id, item.url, item.id) : [];
  res.status(201).json({ item, duplicateOf: duplicates[0] ? { id: duplicates[0].id, title: duplicates[0].title } : null });
}

export async function upload(req: Request, res: Response) {
  if (!req.file) throw ApiError.badRequest('Attach a file in the "file" field');
  const fields = uploadFieldsSchema.parse(req.body ?? {});
  res.status(201).json({ item: await service.createFromUpload(req.user!.id, req.file, fields) });
}

export async function list(req: Request, res: Response) {
  res.json(await service.listItems(req.user!.id, req.query as unknown as ListItemsQuery));
}

export async function reminders(req: Request, res: Response) {
  res.json(await listReminders(req.user!.id));
}

export async function counts(req: Request, res: Response) {
  res.json({ counts: await service.itemCounts(req.user!.id) });
}

export async function get(req: Request<IdParams>, res: Response) {
  res.json({ item: await service.getItem(req.user!.id, req.params.id) });
}

export async function update(req: Request<IdParams, unknown, UpdateItemInput>, res: Response) {
  res.json({ item: await service.updateItem(req.user!.id, req.params.id, req.body) });
}

export async function remove(req: Request<IdParams>, res: Response) {
  await service.deleteItem(req.user!.id, req.params.id);
  res.status(204).end();
}

export async function bulk(req: Request<NoParams, unknown, BulkInput>, res: Response) {
  res.json(await service.bulkUpdate(req.user!.id, req.body));
}

export async function reprocess(req: Request<IdParams>, res: Response) {
  res.json({ item: await service.reprocessItem(req.user!.id, req.params.id) });
}

export async function reader(req: Request<IdParams>, res: Response) {
  res.json(await service.getReader(req.user!.id, req.params.id));
}

export async function progress(req: Request<IdParams, unknown, { progress: number; seconds: number }>, res: Response) {
  res.json(await service.recordProgress(req.user!.id, req.params.id, req.body.progress, req.body.seconds));
}
