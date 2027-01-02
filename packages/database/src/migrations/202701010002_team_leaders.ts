import type { Migration } from '../migrate/types';
import { STAFF_USERS, type StaffUserDoc } from '../modules/identity/documents';

export const teamLeaders: Migration = {
  id: '202701010002_team_leaders',
  description: 'Give every team without a leader its oldest active admin.',
  async up(db) {
    const users = db.collection<StaffUserDoc>(STAFF_USERS);
    const admins = await users
      .find({ role: 'ADMIN', isActive: true })
      .sort({ createdAt: 1, _id: 1 })
      .toArray();
    for (const admin of admins) {
      const team = { side: admin.side, partnerId: admin.partnerId };
      if (await users.findOne({ ...team, isTeamLeader: true })) continue;
      await users.updateOne({ _id: admin._id }, { $set: { isTeamLeader: true } });
    }
  },
};
