import type { Migration } from '../migrate/types';
import { baselineInfrastructureIndexes } from './202612221200_baseline_infrastructure_indexes';
import { helpCenterCollections } from './202612261200_help_center_indexes';

/** Register new migrations here, in ascending id order. Never edit or reorder a merged migration. */
export const migrations: readonly Migration[] = [
  baselineInfrastructureIndexes,
  helpCenterCollections,
];
