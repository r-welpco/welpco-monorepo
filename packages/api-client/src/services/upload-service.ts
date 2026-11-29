import { apiClient } from "../client";

interface PresignedUrlResponse {
  uploadUrl: string;
  fileKey: string;
  publicUrl: string;
}

export async function getPresignedUrl(
  fileName: string,
  contentType: string
): Promise<PresignedUrlResponse> {
  return apiClient.post<PresignedUrlResponse>("/api/uploads/presigned-url", {
    fileName,
    contentType,
  });
}

/**
 * A file picked on React Native (expo-image-picker, expo-document-picker…).
 * `uri` is a local `file://` (or `content://`) URI readable with `fetch`.
 */
export interface NativeUpload {
  uri: string;
  name: string;
  /** MIME type, e.g. "image/jpeg". */
  type: string;
  /** Size in bytes, when the picker reports it. */
  size?: number;
}

/** A browser `File` or a React Native picked file. */
export type UploadInput = File | NativeUpload;

export function isNativeUpload(input: UploadInput): input is NativeUpload {
  return typeof (input as NativeUpload).uri === "string";
}

/** Reads a native file's bytes (React Native's fetch supports local file URIs). */
export async function readNativeUpload(file: NativeUpload): Promise<Blob> {
  const response = await fetch(file.uri);
  return response.blob();
}

export async function uploadFileToS3(uploadUrl: string, file: UploadInput): Promise<void> {
  const body = isNativeUpload(file) ? await readNativeUpload(file) : file;
  const response = await fetch(uploadUrl, {
    method: "PUT",
    body,
    headers: {
      "Content-Type": file.type,
    },
  });

  if (!response.ok) {
    throw new Error(`Upload failed: ${response.statusText}`);
  }
}
