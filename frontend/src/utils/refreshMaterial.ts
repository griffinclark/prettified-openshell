import type { RefreshStrategy } from '../types';

// What the gateway signs in with for each strategy it performs: the names it
// reads from a refresh's material, in crates/openshell-credential-issuer/src/
// refresh/minter.rs at v0.1.13. It takes a few more, for services that need
// them.
type Material = { required: string[]; optional: string[] };

export const REFRESH_MATERIAL: Partial<Record<RefreshStrategy, Material>> = {
  'oauth2-refresh-token': {
    required: ['client_id', 'refresh_token'],
    optional: ['client_secret'],
  },
  'oauth2-client-credentials': {
    required: ['client_id', 'client_secret'],
    optional: ['tenant_id'],
  },
  'google-service-account-jwt': {
    required: ['client_email', 'private_key'],
    optional: ['subject'],
  },
  'aws-sts-assume-role': {
    required: ['role_arn'],
    optional: [
      'session_name',
      'external_id',
      'aws_region',
      'aws_access_key_id',
      'aws_secret_access_key',
      'aws_session_token',
    ],
  },
};

// strategy_secret_material_keys, for every strategy.
const SECRET = [
  'client_secret',
  'refresh_token',
  'private_key',
  'aws_secret_access_key',
  'aws_session_token',
];

export const isSecretMaterial = (key: string): boolean => SECRET.includes(key);
