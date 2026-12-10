/**
 * Rút gọn dữ liệu pin/board trả về từ API thành dạng gọn cho agent đọc:
 * bỏ các trường không giúp gì cho việc tham khảo thiết kế, thêm link xem trên Pinterest.
 */

import type { Board, Pin } from "./pinterestClient.js";
import { pickImageUrl } from "./pinImage.js";

export interface PinSummary {
  id: string;
  title: string | null;
  description: string | null;
  altText: string | null;
  /** Website gốc mà pin trỏ tới; với pin thiết kế web thường là trang web thật hoặc trang Dribbble/Behance. */
  sourceLink: string | null;
  pinterestUrl: string;
  dominantColor: string | null;
  boardId: string | null;
  boardSectionId: string | null;
  thumbnailUrl: string | null;
  largeImageUrl: string | null;
}

export interface BoardSummary {
  id: string;
  name: string;
  description: string | null;
  pinCount: number | null;
  privacy: string | null;
}

export function summarizePin(pin: Pin): PinSummary {
  return {
    id: pin.id,
    title: emptyToNull(pin.title),
    description: emptyToNull(pin.description),
    altText: emptyToNull(pin.alt_text),
    sourceLink: emptyToNull(pin.link),
    pinterestUrl: `https://www.pinterest.com/pin/${pin.id}/`,
    dominantColor: emptyToNull(pin.dominant_color),
    boardId: pin.board_id ?? null,
    boardSectionId: pin.board_section_id ?? null,
    thumbnailUrl: pickImageUrl(pin, "400x300"),
    largeImageUrl: pickImageUrl(pin, "1200x"),
  };
}

export function summarizeBoard(board: Board): BoardSummary {
  return {
    id: board.id,
    name: board.name,
    description: emptyToNull(board.description),
    pinCount: board.pin_count ?? null,
    privacy: board.privacy ?? null,
  };
}

function emptyToNull(value: string | null | undefined): string | null {
  const trimmed = value?.trim();
  return trimmed ? trimmed : null;
}
