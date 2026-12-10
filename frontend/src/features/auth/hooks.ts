import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router';
import { toast } from 'sonner';
import * as authApi from './api';
import { useThemeStore } from '@/stores/theme.store';
import type { User } from '@/types/api';
import { clearOfflineData, flushOutbox, rememberUser } from '@/lib/offline';
import { setMonitoringUser } from '@/lib/monitoring';

export const meKey = ['me'] as const;

export function useMe() {
  return useQuery({ queryKey: meKey, queryFn: authApi.fetchMe, staleTime: 5 * 60_000, retry: false });
}

export function useProviders() {
  return useQuery({ queryKey: ['auth-providers'], queryFn: authApi.fetchProviders, staleTime: Infinity });
}

/** After sign-in: cache the user and adopt their saved theme. */
function useOnSignedIn() {
  const qc = useQueryClient();
  const setMode = useThemeStore((s) => s.setMode);
  return (user: User) => {
    qc.setQueryData(meKey, user);
    // Also wipes another account's offline copies if someone else used this device before.
    void rememberUser(user);
    if (user.preferences.theme !== 'system') setMode(user.preferences.theme);
  };
}

export function useLogin() {
  const onSignedIn = useOnSignedIn();
  return useMutation({ mutationFn: authApi.login, onSuccess: onSignedIn });
}

export function useRegister() {
  const onSignedIn = useOnSignedIn();
  return useMutation({ mutationFn: authApi.register, onSuccess: onSignedIn });
}

export function useLogout() {
  const qc = useQueryClient();
  const navigate = useNavigate();
  return useMutation({
    // Send changes made offline first; then nothing of this account stays on the device.
    mutationFn: async () => {
      await flushOutbox().catch(() => undefined);
      return authApi.logout();
    },
    onSettled: () => {
      void clearOfflineData();
      setMonitoringUser(null);
      qc.setQueryData(meKey, null);
      qc.removeQueries({ predicate: (q) => q.queryKey[0] !== 'me' });
      navigate('/', { replace: true });
    },
  });
}

export function useLogoutAll() {
  const qc = useQueryClient();
  const navigate = useNavigate();
  return useMutation({
    mutationFn: async () => {
      await flushOutbox().catch(() => undefined);
      return authApi.logoutAll();
    },
    onSuccess: () => {
      void clearOfflineData();
      setMonitoringUser(null);
      qc.setQueryData(meKey, null);
      toast.success('Signed out of all devices');
      navigate('/login', { replace: true });
    },
  });
}

export function useUpdateMe() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: authApi.updateMe,
    onSuccess: (user) => qc.setQueryData(meKey, user),
  });
}

export function useChangePassword() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: authApi.changePassword,
    onSuccess: (user) => qc.setQueryData(meKey, user),
  });
}
