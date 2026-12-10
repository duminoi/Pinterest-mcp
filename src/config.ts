/**
 * Đọc cấu hình từ biến môi trường một lần lúc khởi động.
 * Server chạy qua stdio nên không có file cấu hình riêng: client MCP
 * (Claude Code, Claude Desktop...) truyền biến môi trường khi khởi chạy.
 */

const PRODUCTION_API_BASE_URL = "https://api.pinterest.com/v5";

export interface ServerConfig {
  accessToken: string;
  apiBaseUrl: string;
}

export function loadConfig(): ServerConfig {
  const accessToken = process.env.PINTEREST_ACCESS_TOKEN?.trim();
  if (!accessToken) {
    throw new Error(
      "Thiếu biến môi trường PINTEREST_ACCESS_TOKEN. " +
        "Tạo access token có scope boards:read và pins:read tại https://developers.pinterest.com/apps/ rồi truyền vào khi đăng ký MCP server.",
    );
  }

  // Cho phép trỏ sang sandbox (https://api-sandbox.pinterest.com/v5) khi app Pinterest còn ở trial access.
  const apiBaseUrl = (process.env.PINTEREST_API_BASE_URL?.trim() || PRODUCTION_API_BASE_URL).replace(/\/+$/, "");

  return { accessToken, apiBaseUrl };
}
