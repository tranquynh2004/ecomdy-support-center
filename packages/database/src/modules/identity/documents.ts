import type { AgentRole, AgentSide } from '@ecomdy/contracts';
import type { Document, ObjectId } from 'mongodb';

export const STAFF_USERS = 'staff_users';

export interface StaffUserDoc extends Document {
  _id: ObjectId;
  email: string;
  displayName: string;
  role: AgentRole;
  side: AgentSide;
  partnerId: ObjectId | null;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
}
