export type UserRole = 'admin' | 'mentor' | 'manager' | 'learner';

export interface AuthPrincipal {
  userId: string;
  role: UserRole;
  accountStatus: 'active' | 'locked';
  assignedIntakeIds: string[];
}

export function canAccessAdminWorkspace(role: UserRole): boolean {
  return role === 'admin' || role === 'mentor' || role === 'manager';
}

export function canViewUserDirectoryOrPii(role: UserRole): boolean {
  // General managers strictly only view aggregate reports, never PII directories or private notes
  return role === 'admin' || role === 'mentor';
}

export function canViewPrivateNotes(role: UserRole): boolean {
  return role === 'admin' || role === 'mentor';
}

export function canApproveAttendance(actor: AuthPrincipal, targetUserId: string, intakeId: string): boolean {
  if (actor.accountStatus !== 'active') return false;
  if (actor.userId === targetUserId) return false; // Never self-approve
  if (actor.role === 'admin') return true;
  if (actor.role === 'mentor') return actor.assignedIntakeIds.includes(intakeId);
  return false;
}

export function canManageIntake(actor: AuthPrincipal, intakeId: string): boolean {
  if (actor.accountStatus !== 'active') return false;
  if (actor.role === 'admin') return true;
  if (actor.role === 'mentor') return actor.assignedIntakeIds.includes(intakeId);
  return false;
}

export function redactPrivateFieldsForRole<T extends { private_note?: string | null }>(
  row: T,
  viewerRole: UserRole
): T {
  if (canViewPrivateNotes(viewerRole)) {
    return row;
  }
  return {
    ...row,
    private_note: undefined,
  };
}
