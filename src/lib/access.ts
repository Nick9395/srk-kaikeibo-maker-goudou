import type { Role } from "./limits";

export type AccessUser = {
  role: Role;
  isActive: boolean;
  mustChangePassword: boolean;
  twoFactorEnabled: boolean;
  contactEmail: string | null;
  email: string;
};

export function registeredEmail(user: AccessUser): string | null {
  if (user.role === "contractor") {
    return user.email;
  }
  return user.contactEmail;
}

export function requiresTwoFactor(role: Role): boolean {
  return role === "contractor" || role === "tax_accountant";
}

export function canAccessBusiness(user: AccessUser): boolean {
  if (!user.isActive || user.mustChangePassword) {
    return false;
  }
  if (requiresTwoFactor(user.role) && !user.twoFactorEnabled) {
    return false;
  }
  if ((requiresTwoFactor(user.role) || user.twoFactorEnabled) && !registeredEmail(user)) {
    return false;
  }
  return true;
}

export function canManageMembers(role: Role): boolean {
  return role === "contractor";
}

export function canViewMonitorLog(isOperator: boolean): boolean {
  return isOperator;
}

export function assertSameCompany(
  sessionCompanyId: string,
  requestedCompanyId: string,
): boolean {
  return sessionCompanyId === requestedCompanyId;
}

export function nextPathAfterLogin(user: AccessUser): string {
  if (user.mustChangePassword) {
    return "/password/change";
  }
  return "/";
}
