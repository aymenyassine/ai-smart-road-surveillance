export enum SmartRoadRole {
  ADMIN = "ADMIN",
  REPORT_MANAGER = "REPORT_MANAGER",
  OPERATOR = "OPERATOR",
  DETECTION_WRITE = "DETECTION_WRITE",
}

const ALLOWED_ROLES = new Set<string>(Object.values(SmartRoadRole));

export function isSmartRoadRole(value: string): value is SmartRoadRole {
  return ALLOWED_ROLES.has(value);
}

export function parseSmartRoadRoles(
  rawRoles: readonly string[] | undefined
): SmartRoadRole[] {
  if (!rawRoles) {
    return [];
  }
  const unique = new Set<SmartRoadRole>();
  for (const role of rawRoles) {
    if (isSmartRoadRole(role)) {
      unique.add(role);
    }
  }
  return Array.from(unique).sort();
}
