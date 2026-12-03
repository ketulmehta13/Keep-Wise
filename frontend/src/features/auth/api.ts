import { api, ApiError } from '@/lib/api';
import type { User, UserPreferences } from '@/types/api';
import { getCachedUser, isNetworkError, rememberUser } from '@/lib/offline';
import type { ChangePasswordValues, LoginValues, RegisterValues } from './schemas';

interface UserResponse {
  user: User;
}

/** Returns the signed-in user, or null when there is no valid session. */
export async function fetchMe(): Promise<User | null> {
  try {
    const { user } = await api<UserResponse>('/auth/me');
    if (user) void rememberUser(user);
    return user;
  } catch (err) {
    if (err instanceof ApiError && (err.status === 401 || err.status === 403)) return null;
    // No connection: open the app for the last account signed in here, so its offline copies can be read.
    if (isNetworkError(err)) {
      const cached = await getCachedUser();
      if (cached) return cached;
    }
    throw err;
  }
}

export const login = (body: LoginValues) =>
  api<UserResponse>('/auth/login', { method: 'POST', body }).then((r) => r.user);

export const register = (body: RegisterValues) =>
  api<UserResponse>('/auth/register', { method: 'POST', body }).then((r) => r.user);

export const logout = () => api<void>('/auth/logout', { method: 'POST' });

export const logoutAll = () => api<void>('/auth/logout-all', { method: 'POST' });

export const fetchProviders = () => api<{ google: boolean; passwordReset?: boolean }>('/auth/providers');

/** Always succeeds the same way, whether or not the address has an account. */
export const forgotPassword = (email: string) => api<{ ok: true }>('/auth/forgot-password', { method: 'POST', body: { email } });

export const resetPassword = (token: string, password: string) =>
  api<{ ok: true }>('/auth/reset-password', { method: 'POST', body: { token, password }, noRefresh: true });

export interface UpdateMeBody {
  name?: string;
  preferences?: Partial<UserPreferences>;
}

export const updateMe = (body: UpdateMeBody) =>
  api<UserResponse>('/users/me', { method: 'PATCH', body }).then((r) => r.user);

export const changePassword = (body: Omit<ChangePasswordValues, 'confirmPassword'>) =>
  api<UserResponse>('/users/me/password', { method: 'POST', body }).then((r) => r.user);
