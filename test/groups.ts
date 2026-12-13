import { goldenModel } from './golden.ts';

/** Two placements of KMS, each reached by way of a different app group. */
export const SIGNING = {
  'system-signing': { name: 'Signing' },
  'group-signing': { name: 'Signing platform', in: 'system-signing' },
  'app-person': { name: 'Person', kind: 'service', in: 'group-signing' },
  'app-corporate': { name: 'Corporate', kind: 'service', in: 'group-signing' },
  'group-person-crypto': { name: 'Crypto', in: 'app-person', description: 'Handles personal signatures.' },
  'group-corporate-crypto': { name: 'Crypto', in: 'app-corporate' },
  'component-auth': { name: 'Auth', in: 'app-person' },
  'component-person-signer': { name: 'Personal signer', in: 'group-person-crypto' },
  'component-corpo-signer': { name: 'Corporate signer', in: 'group-corporate-crypto' },
  'component-kms': { name: 'Keys', in: ['group-person-crypto', 'group-corporate-crypto'] },
};

export const CORE = {
  'system-shop': { name: 'Shop' },
  'system-provider': { name: 'Provider', external: true },
  'app-core': { name: 'Core', kind: 'service', in: 'system-shop' },
  'group-kernel': { name: 'Trusted Kernel', in: 'app-core' },
  'component-service': { name: 'Service', in: 'app-core' },
  'component-decide': { name: 'Decide', in: 'group-kernel' },
  'component-egress': { name: 'Egress', in: 'group-kernel' },
  'connection-start': { from: 'component-service', to: 'component-decide' },
  'connection-gate': { from: 'component-decide', to: 'component-egress' },
  'connection-call': { from: 'component-egress', to: 'system-provider' },
};

/** The same journey with the gate and its private store grouped, or left directly in the app. */
export function payment(grouped: boolean) {
  const m = goldenModel();
  m['component-gate'] = { name: 'Gate', in: grouped ? 'group-card' : 'app-gateway' };
  m['flow-verify'].at = 'component-gate';
  m['flow-pass'].at = 'component-gate';
  m['connection-shopper-gateway'].to = 'component-gate';
  m['store-db'].in = grouped ? 'group-local' : 'app-engine';
  m['rule-pass'] = { name: 'Through gateway', kind: 'way', from: 'person-shopper', through: 'app-gateway', to: 'app-engine' };
  if (grouped) {
    m['group-shop'] = { name: 'Ordering', in: 'system-shop' };
    m['app-gateway'].in = 'group-shop';
    m['app-engine'].in = 'group-shop';
    m['group-card'] = { name: 'Card', in: 'app-gateway' };
    m['group-local'] = { name: 'Local', in: 'app-engine' };
  }
  return m;
}
