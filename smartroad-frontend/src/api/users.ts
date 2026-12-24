import { apiClient } from "../lib/api";

export type CreatableUserRole = "ADMIN" | "REPORT_MANAGER" | "OPERATOR";

export interface AdminUserResponse {
  id: number;
  login: string;
  nom: string;
  prenom: string;
  role: CreatableUserRole | (string & {});
  actif: boolean;
  createdAt: string;
}

export interface AdminUserCreateRequest {
  login: string;
  prenom: string;
  nom: string;
  email?: string;
  password: string;
  role: CreatableUserRole;
  temporaryPassword: boolean;
}

export async function fetchAdminUsers(): Promise<AdminUserResponse[]> {
  const response = await apiClient.get<AdminUserResponse[]>("/admin/users");
  return response.data;
}

export async function createAdminUser(
  payload: AdminUserCreateRequest,
): Promise<AdminUserResponse> {
  const response = await apiClient.post<AdminUserResponse>(
    "/admin/users",
    payload,
  );
  return response.data;
}
