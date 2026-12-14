import test from 'node:test';
import assert from 'node:assert/strict';
import './offline-guard.mjs';
import { createIntegration } from './integration-manifest.mjs';
import { syntheticCatalog, U1 } from '../domain/fixtures-i0.mjs';

test('K app actions isolate optional feedback and return authorization from model arguments', () => {
  const { app, tools, fit, circulation } = createIntegration({});
  for (const k of Object.keys(app)) assert.ok(!Object.hasOwn(tools, k));
  const owner = U1,
    target = { itemId: '1234', skuId: 'blue' };
  const bodyMeasurements = { consentGranted: true, chestNetCm: 93 };
  fit.saveProfile(owner, { confirmed: true, revision: 0, bodyMeasurements });
  const feedback = app['app:save_fit_feedback'];
  const record = {
    measurementConditions: 'coat',
    part: 'shoulder',
    feeling: 'tight',
    itemId: 'forged',
    bodyMeasurements,
  };
  assert.throws(
    () => feedback({ owner, target }, { revision: 1, record }),
    /CONSENT_REQUIRED/,
  );
  feedback({ owner, target, confirmed: true }, { revision: 1, record });
  assert.deepEqual(
    fit.privateProfile(owner, true).bodyMeasurements,
    bodyMeasurements,
  );
  const [saved] = fit.authorizedFeedback(
    owner,
    { ...target, measurementConditions: 'coat' },
    true,
  );
  assert.equal(saved.itemId, target.itemId);
  assert.ok(!saved.bodyMeasurements);
  const id = 'g-grey',
    loanId = 'loan';
  circulation.register(syntheticCatalog().garments.get(id));
  app['app:transition_garment_lifecycle'](
    { owner, id },
    {
      revision: 0,
      availability: 'lent',
      loanId,
      dueAt: 1,
      reminderConsent: true,
    },
  );
  assert.deepEqual(circulation.reminders(owner), []);
  const back = app['app:confirm_loan_return'];
  assert.throws(
    () => back({ owner, loanId }, { confirmed: true }),
    /CONSENT_REQUIRED/,
  );
  assert.equal(
    back({ owner, loanId, confirmed: true }).availability,
    'available',
  );
});
