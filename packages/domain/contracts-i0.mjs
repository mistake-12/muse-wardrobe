import Ajv2020 from 'ajv/dist/2020.js';
import addFormats from 'ajv-formats';
import { isDeepStrictEqual } from 'node:util';
import contract from '../../docs/contracts/openapi.json' with { type: 'json' };
import { fail } from './index.mjs';
import { redactEvent } from './redact.mjs';
const { components } = contract;
const ajv = new Ajv2020({ strict: false, ownProperties: true });
addFormats(ajv);
const validators = new Map();
export function assertDTO(name, value) {
  if (!Object.hasOwn(components.schemas, name))
    throw new TypeError('Unknown schema');
  if (!validators.has(name))
    validators.set(
      name,
      ajv.compile({ $ref: '#/components/schemas/' + name, components }),
    );
  const validate = validators.get(name);
  if (!validate(value))
    fail(
      422,
      'invalid_dto',
      name +
        ' ' +
        validate.errors[0].instancePath +
        ' ' +
        validate.errors[0].keyword,
    );
  return value;
}
export const cardTypes = Object.freeze([
  ...components.schemas.CardBlock.properties.type.enum,
]);
export const lookTools = ['compose_look', 'revise_look', 'compare_outfits'].map(
  (name) => {
    const input_schema = structuredClone(components.schemas[name]);
    // Qoder receives a self-contained schema, without OpenAPI-local pointers.
    if (name !== 'compare_outfits')
      input_schema.properties[name === 'compose_look' ? 'slots' : 'patch'] = {
        ...components.schemas.LookSlots,
        additionalProperties: components.schemas.LookSlot,
      };
    return { type: 'custom', name, input_schema };
  },
);

// Normalize before rendering. Unknown actions are never dispatched or copied into the fallback.
export function replayReply(input, supported = cardTypes) {
  if (
    !Array.isArray(input?.blocks) ||
    input.blocks.length > 128 ||
    !input.entities ||
    Array.isArray(input.entities) ||
    typeof input.entities !== 'object'
  )
    fail(422, 'invalid_reply', 'Invalid reply');
  const entities = Object.create(null),
    ids = new Set();
  const blocks = input.blocks.map((block) => {
    if (block?.id && ids.has(block.id))
      fail(422, 'duplicate_block', 'Duplicate block');
    if (block?.id) ids.add(block.id);
    if (block?.kind !== 'card') return block;
    if (!cardTypes.includes(block.type) || !supported.includes(block.type)) {
      const summary =
        typeof block.fallbackSummary === 'string'
          ? block.fallbackSummary.trim()
          : '';
      return {
        kind: 'text',
        ...(block.id ? { id: block.id } : {}),
        text:
          summary && !/[<>\[\]()]|https?:|javascript:/i.test(summary)
            ? summary.slice(0, 500)
            : '此卡片暂不支持，请更新客户端查看。',
      };
    }
    assertDTO('CardBlock', block);
    const ref = block.entityRef,
      entity = input.entities[ref];
    if (
      !Object.hasOwn(input.entities, ref) ||
      !entity ||
      (entity.kind && entity.kind !== block.type)
    )
      fail(422, 'missing_snapshot', 'Missing or mismatched snapshot');
    entities[ref] = entity;
    return block;
  });
  return assertDTO('Reply', redactEvent({ ...input, blocks, entities }));
}
export function requireOwned(row, owner) {
  if (!owner || row?.owner !== owner) fail(404, 'not_found', '记录不存在');
  return row;
}
// Catalogs must be server-resolved and scoped to this turn. No client-supplied prices.
export function validateLook(look, { owner, parent, garments, snapshots }) {
  requireOwned(look, owner);
  assertDTO('LookVersion', look);
  if (look.parentId !== null || parent) {
    requireOwned(parent, owner);
    if (
      parent.id !== look.parentId ||
      parent.lookId !== look.lookId ||
      parent.revision + 1 !== look.revision
    )
      fail(409, 'stale_version', '版本冲突');
    for (const key of parent.lockedSlots)
      if (
        !look.lockedSlots.includes(key) ||
        !isDeepStrictEqual(parent.slots[key], look.slots[key])
      )
        fail(422, 'locked_slot', '锁定项不可更改');
    const limit = parent.constraints.maxNewSpendMinor;
    if (
      limit != null &&
      (look.constraints.currency !== parent.constraints.currency ||
        !(look.constraints.maxNewSpendMinor <= limit))
    )
      fail(422, 'budget_changed', '不可放宽预算');
  } else if (look.revision !== 1) fail(409, 'stale_version', '缺少上一版本');
  for (const key of look.lockedSlots)
    if (!Object.hasOwn(look.slots, key)) fail(422, 'locked_slot', '缺少锁定项');
  let total = 0;
  for (const [key, slot] of Object.entries(look.slots)) {
    if (slot.kind === 'owned') {
      const garment = requireOwned(garments.get(slot.garmentId), owner);
      if (
        garment.revision !== slot.revision ||
        garment.category !== key ||
        garment.deletedAt ||
        garment.availability !== 'available'
      )
        fail(422, 'garment_unavailable', '衣物不可用');
    } else {
      const item = requireOwned(snapshots.get(slot.snapshotId), owner);
      if (
        !Number.isSafeInteger(item.priceMinor) ||
        item.priceMinor < 0 ||
        item.currency !== look.constraints.currency
      )
        fail(422, 'unknown_price', '价格未知或币种不同');
      total += item.priceMinor;
      if (
        !Number.isSafeInteger(total) ||
        total > look.constraints.maxNewSpendMinor
      )
        fail(422, 'over_budget', '超出预算');
    }
  }
  return { look, newSpendMinor: total };
}
