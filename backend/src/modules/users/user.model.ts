import { Schema, model, type HydratedDocument, type InferSchemaType } from 'mongoose';

export const USER_ROLES = ['user', 'admin'] as const;
export type UserRole = (typeof USER_ROLES)[number];

export const THEMES = ['light', 'dark', 'system'] as const;

const preferencesSchema = new Schema(
  {
    theme: { type: String, enum: THEMES, default: 'system' },
    digestEnabled: { type: Boolean, default: true },
    digestDay: { type: Number, min: 0, max: 6, default: 0 }, // 0 = Sunday
    resurfaceEnabled: { type: Boolean, default: true },
    /** Off = nothing of this user's is sent to Claude or embedded (keyword search only). */
    aiEnabled: { type: Boolean, default: true },
    timezone: { type: String, default: 'UTC', maxlength: 64 },
  },
  { _id: false },
);

const userSchema = new Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 80 },
    email: { type: String, required: true, lowercase: true, trim: true, maxlength: 254 },
    passwordHash: { type: String, select: false },
    googleId: { type: String },
    avatarUrl: { type: String, maxlength: 2048 },
    role: { type: String, enum: USER_ROLES, default: 'user' },
    isDisabled: { type: Boolean, default: false },
    emailVerified: { type: Boolean, default: false },
    preferences: { type: preferencesSchema, default: () => ({}) },
    lastLoginAt: { type: Date },
    /** When the last weekly digest went out (claim marker for the scheduler). */
    lastDigestAt: { type: Date },
    /**
     * Pending "forgot password" link: only a SHA-256 hash of the emailed token is stored, it expires
     * after 30 minutes and is cleared on use. Never selected by default.
     */
    passwordReset: {
      type: new Schema({ tokenHash: String, expiresAt: Date, requestedAt: Date }, { _id: false }),
      select: false,
    },
    /** Daily highlight review streak (days are in the user's time zone). */
    reviewStats: {
      streak: { type: Number, min: 0, default: 0 },
      bestStreak: { type: Number, min: 0, default: 0 },
      lastDay: { type: String, maxlength: 10 },
    },
    /** First-run checklist. Steps are ticked by the server when the user first does each thing. */
    onboarding: {
      /** Only accounts created after onboarding shipped get the checklist; older accounts read false. */
      active: { type: Boolean, default: false },
      saved: { type: Boolean, default: false },
      searched: { type: Boolean, default: false },
      asked: { type: Boolean, default: false },
      dismissed: { type: Boolean, default: false },
    },
  },
  { timestamps: true },
);

userSchema.index({ email: 1 }, { unique: true });
userSchema.index({ googleId: 1 }, { unique: true, sparse: true });
userSchema.index({ 'passwordReset.tokenHash': 1 }, { sparse: true });
userSchema.index({ role: 1 });
userSchema.index({ createdAt: -1 });

export type User = InferSchemaType<typeof userSchema>;
export type UserDoc = HydratedDocument<User>;

export const UserModel = model('User', userSchema);

/** Public shape sent to clients — never includes passwordHash or googleId. */
export function toPublicUser(user: UserDoc | (User & { _id: unknown })) {
  return {
    id: String(user._id),
    name: user.name,
    email: user.email,
    avatarUrl: user.avatarUrl ?? null,
    role: user.role,
    emailVerified: user.emailVerified,
    preferences: {
      theme: user.preferences?.theme ?? 'system',
      digestEnabled: user.preferences?.digestEnabled ?? true,
      digestDay: user.preferences?.digestDay ?? 0,
      resurfaceEnabled: user.preferences?.resurfaceEnabled ?? true,
      aiEnabled: user.preferences?.aiEnabled ?? true,
      timezone: user.preferences?.timezone ?? 'UTC',
    },
    onboarding: {
      active: user.onboarding?.active ?? false,
      saved: user.onboarding?.saved ?? false,
      searched: user.onboarding?.searched ?? false,
      asked: user.onboarding?.asked ?? false,
      dismissed: user.onboarding?.dismissed ?? false,
    },
    createdAt: user.createdAt,
  };
}

export type PublicUser = ReturnType<typeof toPublicUser>;
