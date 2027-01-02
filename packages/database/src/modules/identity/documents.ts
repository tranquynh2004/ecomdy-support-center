import type { AgentRole, AgentSide } from '@ecomdy/contracts';
import type { Document, ObjectId } from 'mongodb';

export const STAFF_USERS = 'staff_users';

export const PARTNERS = 'partners';

export interface PartnerDoc extends Document {
  _id: ObjectId;
  name: string;
  nameKey: string;
  createdAt: Date;
}

export interface StaffUserDoc extends Document {
  _id: ObjectId;
  email: string;
  displayName: string;
  role: AgentRole;
  side: AgentSide;
  partnerId: ObjectId | null;
  isActive: boolean;
  isTeamLeader?: boolean;
  lastSignInAt?: Date;
  removedAt?: Date | null;
  createdAt: Date;
  updatedAt: Date;
}
