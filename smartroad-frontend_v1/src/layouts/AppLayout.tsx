// Legacy re-export — the new shell is AppShell.tsx
// Old pages (admin/*, manager/*, operator/*) still reference these names.
// They are now unused in routing but kept to avoid stale imports breaking the build.
export { AppShell as AdminLayout, AppShell as ManagerLayout, AppShell as OperatorLayout } from "./AppShell";
