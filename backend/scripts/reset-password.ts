/**
 * Sets a new password for an account and signs it out everywhere. Admin/operator only:
 * there is deliberately no API for this, it needs database access (like make-admin), and the
 * account's role is left unchanged. The password is typed at a prompt, not passed as an
 * argument, so it doesn't end up in shell history.
 *   npm run reset-password -- person@example.com
 */
import readline from 'node:readline';
import mongoose from 'mongoose';
import { connectDb } from '../src/config/db';
import { UserModel } from '../src/modules/users/user.model';
import { SessionModel } from '../src/modules/auth/session.model';
import { AuditModel } from '../src/modules/admin/audit.model';
import { hashPassword } from '../src/modules/auth/auth.service';

function ask(question: string): Promise<string> {
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  return new Promise((resolve) =>
    rl.question(question, (answer) => {
      rl.close();
      resolve(answer);
    }),
  );
}

async function main() {
  const email = process.argv.find((a) => a.includes('@'))?.toLowerCase();
  if (!email) {
    console.error('Usage: npm run reset-password -- <email>');
    process.exit(1);
  }
  const password = await ask('New password (8–128 characters): ');
  if (password.length < 8 || password.length > 128) {
    console.error('Password must be 8–128 characters.');
    process.exit(1);
  }

  await connectDb();
  const user = await UserModel.findOneAndUpdate({ email }, { $set: { passwordHash: await hashPassword(password) } }, { new: true });
  if (!user) {
    console.error(`No account with email ${email}`);
    process.exitCode = 1;
  } else {
    await SessionModel.updateMany({ userId: user._id, revokedAt: null }, { $set: { revokedAt: new Date() } });
    await AuditModel.create({ actorId: null, actorRole: 'system', action: 'password.reset', targetUserId: user._id });
    console.log(`Password updated for ${email} (role: ${user.role}). All existing sessions were signed out.`);
  }
  await mongoose.disconnect();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
