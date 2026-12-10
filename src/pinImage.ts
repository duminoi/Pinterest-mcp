/**
 * Chọn kích thước ảnh của pin và tải ảnh về để trả cho agent dưới dạng nội dung ảnh MCP,
 * nhờ đó agent "nhìn" được bản thiết kế chứ không chỉ đọc mô tả.
 */

import type { Pin } from "./pinterestClient.js";

/** Tên kích thước ảnh mà Pinterest API v5 trả về trong media.images, từ nhỏ đến lớn. */
export const PIN_IMAGE_SIZES = ["150x150", "400x300", "600x", "1200x", "originals"] as const;
export type PinImageSize = (typeof PIN_IMAGE_SIZES)[number];

/** 600px ngang đủ để đọc bố cục, màu và typography mà không tốn quá nhiều token ảnh. */
export const DEFAULT_IMAGE_SIZE: PinImageSize = "600x";

/** Ảnh lớn hơn mức này bị bỏ qua để một lần gọi tool không làm phình ngữ cảnh của agent. */
const MAX_IMAGE_BYTES = 5 * 1024 * 1024;

/** Chỉ tải ảnh từ CDN ảnh của Pinterest, tránh việc server bị dùng để gọi tới URL tuỳ ý. */
const ALLOWED_IMAGE_HOST_SUFFIX = ".pinimg.com";

export interface DownloadedImage {
  base64Data: string;
  mimeType: string;
}

/**
 * Lấy URL ảnh đúng kích thước yêu cầu; nếu pin không có kích thước đó thì thử kích thước
 * lớn hơn gần nhất trước, vì thumbnail quá nhỏ thì không còn đọc được chi tiết thiết kế.
 */
export function pickImageUrl(pin: Pin, preferredSize: PinImageSize): string | null {
  const images = pin.media?.images;
  if (!images) {
    return null;
  }

  const preferredIndex = PIN_IMAGE_SIZES.indexOf(preferredSize);
  const preferredOrLarger = PIN_IMAGE_SIZES.slice(preferredIndex);
  const smaller = PIN_IMAGE_SIZES.slice(0, preferredIndex).reverse();

  for (const size of [...preferredOrLarger, ...smaller]) {
    const url = images[size]?.url;
    if (url) {
      return url;
    }
  }
  return null;
}

/** Trả về `{ error }` thay vì ném lỗi, để một ảnh hỏng không làm hỏng cả kết quả tool. */
export async function downloadPinImage(imageUrl: string): Promise<DownloadedImage | { error: string }> {
  let parsedUrl: URL;
  try {
    parsedUrl = new URL(imageUrl);
  } catch {
    return { error: `URL ảnh không hợp lệ: ${imageUrl}` };
  }

  if (parsedUrl.protocol !== "https:" || !parsedUrl.hostname.endsWith(ALLOWED_IMAGE_HOST_SUFFIX)) {
    return { error: `Bỏ qua ảnh không nằm trên CDN Pinterest: ${imageUrl}` };
  }

  const response = await fetch(parsedUrl);
  if (!response.ok) {
    return { error: `Tải ảnh thất bại (HTTP ${response.status}): ${imageUrl}` };
  }

  const mimeType = response.headers.get("content-type")?.split(";")[0].trim() ?? "";
  if (!mimeType.startsWith("image/")) {
    return { error: `URL không trả về ảnh (content-type: ${mimeType || "không có"}): ${imageUrl}` };
  }

  const bytes = Buffer.from(await response.arrayBuffer());
  if (bytes.byteLength > MAX_IMAGE_BYTES) {
    return { error: `Ảnh quá lớn (${Math.round(bytes.byteLength / 1024)} KB), hãy chọn kích thước nhỏ hơn: ${imageUrl}` };
  }

  return { base64Data: bytes.toString("base64"), mimeType };
}
