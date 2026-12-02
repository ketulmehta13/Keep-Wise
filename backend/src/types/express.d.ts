import type { UserRole } from '../modules/users/user.model';

declare global {
  namespace Express {
    interface AuthUser {
      id: string;
      name: string;
      email: string;
      role: UserRole;
    }
    interface Request {
      user?: AuthUser;
    }
  }
}

export {};
