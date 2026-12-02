/**
 * Grants (or with --revoke, removes) the admin role. There is deliberately no API for
 * this: only someone with server/database access can create admins. Every change is
 * written to the audit log.
 *   npm run make-admin -- person@example.com
 *   npm run make-admin -- person@example.com --revoke
 */
import mongoose from 'mongoose';
import { connectDb } from '../src/config/db';
import { UserModel } from '../src/modules/users/user.model';
import { AuditModel } from '../src/modules/admin/audit.model';

async function main() {
  const email = process.argv.find((a) => a.includes('@'))?.toLowerCase();
  const revoke = process.argv.includes('--revoke');
  if (!email) {
    console.error('Usage: npm run make-admin -- <email> [--revoke]');
    process.exit(1);
  }
  await connectDb();
  const role = revoke ? 'user' : 'admin';
  const user = await UserModel.findOneAndUpdate({ email }, { $set: { role } }, { new: true });
  if (!user) {
    console.error(`No account with email ${email}`);
    process.exitCode = 1;
  } else {
    await AuditModel.create({ actorId: null, actorRole: 'system', action: revoke ? 'role.admin.revoked' : 'role.admin.granted', targetUserId: user._id });
    console.log(`${email} is now ${role === 'admin' ? 'an admin' : 'a regular user'}.`);
  }
  await mongoose.disconnect();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
