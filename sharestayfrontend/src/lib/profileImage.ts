// src/lib/profileImage.ts
import { api } from "./api";

export const PROFILE_IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp", "image/gif"];
export const PROFILE_IMAGE_MAX = 5 * 1024 * 1024;

export function validateProfileImage(file: File): string | null {
  if (!PROFILE_IMAGE_TYPES.includes(file.type)) return "jpg, png, webp, gif 이미지만 올릴 수 있어요.";
  if (file.size > PROFILE_IMAGE_MAX) return "이미지는 5MB 이하만 올릴 수 있어요.";
  return null;
}

export async function uploadProfileImage(file: File) {
  const form = new FormData();
  form.append("file", file);
  const { data } = await api.post<{ profileImageUrl: string }>("/users/me/profile-image", form, {
    headers: { "Content-Type": "multipart/form-data" },
  });
  return data.profileImageUrl;
}

export async function deleteProfileImage() {
  await api.delete("/users/me/profile-image");
}
