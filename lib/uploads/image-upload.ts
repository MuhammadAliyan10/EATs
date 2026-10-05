export type ImageUploadPurpose = "menu" | "deal" | "restaurant" | "profile" | "super-admin-restaurant" | "marketplace";

export async function uploadImageToStorage(
  file: Blob,
  purpose: ImageUploadPurpose,
  restaurantId?: string,
): Promise<string> {
  const headers = new Headers({ "Content-Type": file.type, "X-Upload-Purpose": purpose });
  if (restaurantId) headers.set("X-Restaurant-Id", restaurantId);

  const response = await fetch("/api/uploads/image", {
    method: "POST",
    body: file,
    headers,
  });

  let result: { publicUrl?: string; error?: string };
  try {
    result = await response.json() as { publicUrl?: string; error?: string };
  } catch {
    throw new Error("The upload server returned an unreadable response. Please try again.");
  }

  if (!response.ok || !result.publicUrl) {
    throw new Error(result.error || "Image upload failed. Please try again.");
  }
  return result.publicUrl;
}
