/**
 * Client tối giản cho Pinterest API v5, chỉ gồm các endpoint đọc mà server cần.
 * Tài liệu API: https://developers.pinterest.com/docs/api/v5/
 */

import type { ServerConfig } from "./config.js";

/** Pinterest giới hạn page_size tối đa 250; giữ mặc định nhỏ để kết quả trả về agent không quá dài. */
export const DEFAULT_PAGE_SIZE = 25;
export const MAX_PAGE_SIZE = 250;

export interface PinImageVariant {
  width: number;
  height: number;
  url: string;
}

export interface Pin {
  id: string;
  title?: string | null;
  description?: string | null;
  alt_text?: string | null;
  link?: string | null;
  dominant_color?: string | null;
  board_id?: string;
  board_section_id?: string | null;
  created_at?: string;
  media?: {
    media_type?: string;
    /** Khoá là tên kích thước Pinterest đặt, ví dụ "150x150", "600x", "1200x", "originals". */
    images?: Record<string, PinImageVariant>;
  };
}

export interface Board {
  id: string;
  name: string;
  description?: string | null;
  pin_count?: number;
  privacy?: string;
  created_at?: string;
}

export interface BoardSection {
  id: string;
  name: string;
}

/** Pinterest phân trang bằng "bookmark": truyền lại bookmark của trang trước để lấy trang kế tiếp. */
export interface Page<T> {
  items: T[];
  bookmark: string | null;
}

export interface PageRequest {
  pageSize?: number;
  bookmark?: string;
}

export class PinterestApiError extends Error {
  constructor(
    readonly httpStatus: number,
    message: string,
  ) {
    super(message);
    this.name = "PinterestApiError";
  }
}

export class PinterestClient {
  constructor(private readonly config: ServerConfig) {}

  listBoards(page: PageRequest): Promise<Page<Board>> {
    return this.getPage<Board>("/boards", page);
  }

  listBoardSections(boardId: string, page: PageRequest): Promise<Page<BoardSection>> {
    return this.getPage<BoardSection>(`/boards/${encodeURIComponent(boardId)}/sections`, page);
  }

  listBoardPins(boardId: string, page: PageRequest): Promise<Page<Pin>> {
    return this.getPage<Pin>(`/boards/${encodeURIComponent(boardId)}/pins`, page);
  }

  listBoardSectionPins(boardId: string, sectionId: string, page: PageRequest): Promise<Page<Pin>> {
    const path = `/boards/${encodeURIComponent(boardId)}/sections/${encodeURIComponent(sectionId)}/pins`;
    return this.getPage<Pin>(path, page);
  }

  /** Endpoint này chỉ tìm trong pin của chính tài khoản sở hữu token, không tìm toàn bộ Pinterest. */
  searchOwnPins(query: string, page: PageRequest): Promise<Page<Pin>> {
    return this.getPage<Pin>("/search/pins", page, { query });
  }

  getPin(pinId: string): Promise<Pin> {
    return this.request<Pin>(`/pins/${encodeURIComponent(pinId)}`);
  }

  private async getPage<T>(path: string, page: PageRequest, extraParams: Record<string, string> = {}): Promise<Page<T>> {
    const params: Record<string, string> = {
      ...extraParams,
      page_size: String(clampPageSize(page.pageSize)),
    };
    if (page.bookmark) {
      params.bookmark = page.bookmark;
    }

    const body = await this.request<{ items?: T[]; bookmark?: string | null }>(path, params);
    return { items: body.items ?? [], bookmark: body.bookmark ?? null };
  }

  private async request<T>(path: string, params: Record<string, string> = {}): Promise<T> {
    const url = new URL(this.config.apiBaseUrl + path);
    for (const [key, value] of Object.entries(params)) {
      url.searchParams.set(key, value);
    }

    const response = await fetch(url, {
      headers: {
        Authorization: `Bearer ${this.config.accessToken}`,
        Accept: "application/json",
      },
    });

    if (!response.ok) {
      throw new PinterestApiError(response.status, await describeApiFailure(response));
    }
    return (await response.json()) as T;
  }
}

function clampPageSize(pageSize: number | undefined): number {
  if (!pageSize || pageSize < 1) {
    return DEFAULT_PAGE_SIZE;
  }
  return Math.min(Math.floor(pageSize), MAX_PAGE_SIZE);
}

/** Dịch lỗi HTTP thường gặp thành hướng xử lý cụ thể để agent (và người dùng) biết phải làm gì. */
async function describeApiFailure(response: Response): Promise<string> {
  let apiMessage = "";
  try {
    const body = (await response.json()) as { message?: string };
    apiMessage = body.message ?? "";
  } catch {
    // Body không phải JSON: bỏ qua, chỉ dùng mã HTTP.
  }

  const hints: Record<number, string> = {
    401: "Access token không hợp lệ hoặc đã hết hạn. Hãy tạo token mới và cập nhật PINTEREST_ACCESS_TOKEN.",
    403: "Token thiếu quyền. Cần scope boards:read và pins:read (board bí mật cần thêm boards:read_secret, pins:read_secret).",
    404: "Không tìm thấy board/pin, hoặc nó không thuộc tài khoản sở hữu token.",
    429: "Vượt giới hạn gọi API của Pinterest. Hãy đợi một lúc rồi thử lại.",
  };
  const hint = hints[response.status] ?? "Pinterest API trả về lỗi.";
  return `Pinterest API lỗi HTTP ${response.status}. ${hint}${apiMessage ? ` Chi tiết: ${apiMessage}` : ""}`;
}
