// src/lib/passwordReset.ts
import { api } from "./api";

export async function fetchResetStatus() {
  const { data } = await api.get<{ emailEnabled: boolean }>("/password-reset/status");
  return data.emailEnabled;
}

export async function requestPasswordReset(email: string) {
  const { data } = await api.post<{ message: string }>("/password-reset/request", { email });
  return data.message;
}

export async function confirmPasswordReset(token: string, newPassword: string) {
  const { data } = await api.post<{ message: string }>("/password-reset/confirm", { token, newPassword });
  return data.message;
}
