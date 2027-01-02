import type { Migration } from '../migrate/types';
import { baselineInfrastructureIndexes } from './202612221200_baseline_infrastructure_indexes';
import { helpCenterCollections } from './202612261200_help_center_indexes';
import { staffReadCollections } from './202612291500_staff_read_indexes';
import { identityStaffUsers } from './202612291528_identity_staff_users';
import { staffConversationWrites } from './202612301110_staff_conversation_writes';
import { customerPublicChat } from './202612310001_customer_public_chat';
import { adminLibrarySettings } from './202612310002_admin_library_settings';
import { supportAdminContinuation } from './202612310003_support_admin_continuation';
import { staffNotifications } from './202612310004_staff_notifications';
import { customerHiddenConversations } from './202612310005_customer_hidden_conversations';
import { customerResolutionEvent } from './202612310006_customer_resolution_event';
import { partnerCompanies } from './202701010001_partner_companies';
import { teamLeaders } from './202701010002_team_leaders';

/** Register new migrations here, in ascending id order. Never edit or reorder a merged migration. */
export const migrations: readonly Migration[] = [
  baselineInfrastructureIndexes,
  helpCenterCollections,
  staffReadCollections,
  identityStaffUsers,
  staffConversationWrites,
  customerPublicChat,
  adminLibrarySettings,
  supportAdminContinuation,
  staffNotifications,
  customerHiddenConversations,
  customerResolutionEvent,
  partnerCompanies,
  teamLeaders,
];
