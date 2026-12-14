import { DEFAULT_MODEL, PROMPT_VERSION, resolveTryonInput } from './index.mjs';

// loadPhoto resolves authorized original bytes from the frozen version, never from request URLs.
// checkpoint and storeResult must be private, owner-scoped and idempotent by jobId.
export function createPhotoRunner({
  adapter,
  loadPhoto,
  checkpoint,
  storeResult,
}) {
  return async function run({ owner, binding, jobId, signal, expiresAt }) {
    const context = { owner, binding, jobId, signal, expiresAt };
    const input = await loadPhoto(context);
    const plan = resolveTryonInput(input);
    if (
      plan.person.asset_id !== binding.personRef ||
      input.mode !== binding.mode ||
      input.snapshot.draft_id !== binding.lookVersionId ||
      input.garments.some(
        (g) => g.kind === 'collage' || g.kind === 'tryon_result',
      ) ||
      JSON.stringify(input.garments.map((g) => g.ref_id).sort()) !==
        JSON.stringify(binding.itemRefs.map((i) => i.itemId).sort())
    )
      throw new Error('SNAPSHOT_MISMATCH');
    signal.throwIfAborted();
    const generated = await adapter.generate(input, { signal });
    await checkpoint(context, generated);
    signal.throwIfAborted();
    const image = await adapter.downloadResult(generated, { signal });
    signal.throwIfAborted();
    return {
      resultRef: await storeResult(context, image),
      model: generated.model ?? DEFAULT_MODEL,
      promptVersion: PROMPT_VERSION,
    };
  };
}
