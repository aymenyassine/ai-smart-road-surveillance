import axios from "axios";
import { keycloak } from "../auth/keycloak";

export const apiClient = axios.create({
  baseURL: "/api/v1",
  timeout: 15_000,
});

apiClient.interceptors.request.use(async (config) => {
  if (keycloak.authenticated) {
    try {
      await keycloak.updateToken(30);
    } catch {
      // Laisser la requête échouer en 401 si le refresh échoue
    }
    if (keycloak.token) {
      config.headers.Authorization = `Bearer ${keycloak.token}`;
    }
  }
  return config;
});
