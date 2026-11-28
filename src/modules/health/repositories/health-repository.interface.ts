export const HEALTH_REPOSITORY = Symbol('HEALTH_REPOSITORY');

export interface IHealthRepository {
  /** `true` si la base répond. Ne lève jamais d'exception. */
  ping(): Promise<boolean>;
}
