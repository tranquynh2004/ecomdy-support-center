import type { Migration } from '../migrate/types';
import { baselineInfrastructureIndexes } from './202612221200_baseline_infrastructure_indexes';
import { helpCenterCollections } from './202612261200_help_center_indexes';
import { staffReadCollections } from './202612291500_staff_read_indexes';
import { identityStaffUsers } from './202612291528_identity_staff_users';
import { staffConversationWrites } from './202612301110_staff_conversation_writes';

/** Register new migrations here, in ascending id order. Never edit or reorder a merged migration. */
export const migrations: readonly Migration[] = [
  baselineInfrastructureIndexes,
  helpCenterCollections,
  staffReadCollections,
  identityStaffUsers,
  staffConversationWrites,
];
