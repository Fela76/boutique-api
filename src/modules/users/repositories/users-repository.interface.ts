import type { Role, User } from '@prisma/client';

export const USERS_REPOSITORY = Symbol('USERS_REPOSITORY');

export interface UserListFilters {
  search?: string;
  skip: number;
  take: number;
  sortOrder: 'asc' | 'desc';
}

export interface NewUser {
  nom: string;
  identifiant: string;
  passwordHash: string;
  role: Role;
}

export interface UserChanges {
  nom?: string;
  role?: Role;
  actif?: boolean;
}

/** Toutes les méthodes prennent `boutiqueId` : isolation par boutique (RG-20). */
export interface IUsersRepository {
  list(
    boutiqueId: string,
    filters: UserListFilters,
  ): Promise<{ items: User[]; total: number }>;
  findById(id: string, boutiqueId: string): Promise<User | null>;
  /** Recherche globale : l'identifiant est unique sur toute la plateforme. */
  identifiantExists(identifiant: string): Promise<boolean>;
  /** `actor` : qui crée le compte, pour le journal d'audit. */
  create(
    boutiqueId: string,
    data: NewUser,
    actor?: { userId: string; deviceId: string | null },
  ): Promise<User>;
  update(
    id: string,
    boutiqueId: string,
    changes: UserChanges,
  ): Promise<User | null>;
  setTemporaryPassword(
    id: string,
    boutiqueId: string,
    passwordHash: string,
  ): Promise<boolean>;
}
