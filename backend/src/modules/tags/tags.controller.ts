import type { Request, Response } from 'express';
import * as tagsService from './tags.service';
import type { UpdateTagInput } from './tags.schema';

type NameParams = { name: string };

export async function list(req: Request, res: Response) {
  res.json({ tags: await tagsService.listTags(req.user!.id) });
}

export async function update(req: Request<NameParams, unknown, UpdateTagInput>, res: Response) {
  let name = req.params.name;
  if (req.body.name !== undefined) name = await tagsService.renameTag(req.user!.id, name, req.body.name);
  if (req.body.color !== undefined) await tagsService.setTagColor(req.user!.id, name, req.body.color);
  res.json({ name });
}

export async function remove(req: Request<NameParams>, res: Response) {
  const itemsUpdated = await tagsService.deleteTag(req.user!.id, req.params.name);
  res.json({ itemsUpdated });
}
