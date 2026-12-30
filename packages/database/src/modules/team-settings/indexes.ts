import type { IndexSpec } from '../../indexes';
import { TEAM_SETTINGS } from './documents';

export const teamSettingsIndexes: readonly IndexSpec[] = [
  {
    collection: TEAM_SETTINGS,
    keys: { side: 1, partnerId: 1 },
    options: { name: 'team_scope_unique', unique: true },
  },
  {
    collection: TEAM_SETTINGS,
    keys: { seedKey: 1 },
    options: { name: 'seed_key_unique', unique: true },
  },
];
