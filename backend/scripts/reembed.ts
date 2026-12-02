/**
 * Embeds items that have no vector yet, or were embedded with a different model
 * (e.g. after switching EMBEDDINGS_PROVIDER). Does not call Claude.
 *   npm run reembed
 */
import mongoose from 'mongoose';
import { connectDb } from '../src/config/db';
import { ItemModel } from '../src/modules/items/item.model';
import { getEmbedder } from '../src/services/ai';
import { ensureVectorIndex } from '../src/services/ai/vectorSearch';
import { enrichItem } from '../src/jobs/enrichItem';

async function main() {
  const embedder = getEmbedder();
  if (!embedder) {
    console.error('EMBEDDINGS_PROVIDER is "none" — nothing to do.');
    process.exit(1);
  }
  await connectDb();
  const [probe] = await embedder.embed(['dimension probe'], 'document');
  await ensureVectorIndex(probe!.length);

  const ids = await ItemModel.find({ status: 'ready', embeddingModel: { $ne: embedder.id } }, { _id: 1 }).lean();
  console.log(`Embedding ${ids.length} item(s) with ${embedder.id}…`);
  let done = 0;
  for (const { _id } of ids) {
    try {
      await enrichItem(String(_id), { attempt: 1, isFinalAttempt: true }, { embedOnly: true });
      done++;
    } catch (err) {
      console.warn(`  skipped ${_id}: ${(err as Error).message}`);
    }
  }
  console.log(`Done: ${done}/${ids.length}.`);
  await mongoose.disconnect();
}

main().catch(async (err) => {
  console.error(err);
  await mongoose.disconnect();
  process.exit(1);
});
