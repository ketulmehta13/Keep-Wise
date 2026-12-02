export type ThemeMode = 'light' | 'dark';
/** What the server may store; 'system' means the user never picked one (older accounts). */
export type SavedTheme = ThemeMode | 'system';

export interface UserPreferences {
  theme: SavedTheme;
  digestEnabled: boolean;
  digestDay: number;
  resurfaceEnabled: boolean;
  /** Off = nothing is sent to AI for this account. */
  aiEnabled: boolean;
  timezone: string;
}

export interface User {
  id: string;
  name: string;
  email: string;
  avatarUrl: string | null;
  role: 'user' | 'admin';
  emailVerified: boolean;
  preferences: UserPreferences;
  createdAt: string;
}

export interface ApiErrorBody {
  error: {
    code: string;
    message: string;
    details?: Array<{ path: string; message: string }> | unknown;
  };
}
