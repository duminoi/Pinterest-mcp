# pinterest-design-mcp

MCP server giúp AI agent (Claude Code, Claude Desktop...) tham khảo các thiết kế website bạn đã lưu trên Pinterest. Agent đọc được board, pin, mô tả, và **xem trực tiếp ảnh thiết kế** để phân tích bố cục, màu sắc, typography.

Server dùng **Pinterest API v5 chính thức**, không scrape trang Pinterest.

## Giới hạn cần biết

Pinterest API chỉ cho đọc **board và pin của chính tài khoản sở hữu access token**. Không có endpoint tìm kiếm toàn bộ Pinterest cho app thông thường.

Cách dùng hiệu quả: tạo các board như `Web - Landing page`, `Web - Dashboard`, chia section nếu cần, lưu pin thiết kế vào đó, rồi để agent đọc lại.

## Các tool

| Tool | Chức năng |
| --- | --- |
| `list_boards` | Liệt kê board của tài khoản |
| `list_board_sections` | Liệt kê section trong một board |
| `list_board_pins` | Liệt kê pin trong board hoặc section (chỉ trả metadata và URL ảnh) |
| `search_my_pins` | Tìm theo từ khoá trong pin của chính bạn |
| `get_pin` | Chi tiết một pin, kèm ảnh để agent xem |
| `view_board_moodboard` | Lấy ảnh của nhiều pin đầu board cùng lúc (tối đa 12) để nắm hướng thiết kế chung |

Các tool có phân trang đều nhận `page_size` và `bookmark`. Truyền `bookmark` của lần gọi trước để lấy trang kế tiếp.

Ảnh có các cỡ `150x150`, `400x300`, `600x` (mặc định), `1200x`, `originals`. Nếu pin không có cỡ được yêu cầu, server lấy cỡ lớn hơn gần nhất. Chỉ tải ảnh từ CDN `*.pinimg.com`, ảnh lớn hơn 5 MB bị bỏ qua.

## Cài đặt

Yêu cầu Node.js 18 trở lên.

```powershell
npm install
```

```powershell
npm run build
```

## Lấy access token Pinterest

1. Vào https://developers.pinterest.com/apps/ và tạo app (cần tài khoản Pinterest Business, chuyển đổi miễn phí).
2. Trong trang app, tạo access token với scope `boards:read` và `pins:read`. Muốn đọc board bí mật thì thêm `boards:read_secret` và `pins:read_secret`.
3. App mới thường ở mức **Trial access**: token có thể chỉ dùng được với sandbox. Khi đó đặt thêm `PINTEREST_API_BASE_URL=https://api-sandbox.pinterest.com/v5`, hoặc gửi yêu cầu nâng lên Standard access để đọc dữ liệu thật.

Access token có thời hạn. Khi tool báo lỗi HTTP 401, hãy tạo token mới và cập nhật cấu hình.

## Đăng ký với Claude Code

Thay `<TOKEN>` bằng access token của bạn:

```powershell
claude mcp add pinterest-design --scope user -e PINTEREST_ACCESS_TOKEN=<TOKEN> -- node D:/WORKSPACE/Projects/pinterest-design-mcp/dist/index.js
```

Kiểm tra server đã kết nối:

```powershell
claude mcp list
```

## Đăng ký với Claude Desktop

Thêm vào `claude_desktop_config.json`:

```json
{
  "mcpServers": {
    "pinterest-design": {
      "command": "node",
      "args": ["D:/WORKSPACE/Projects/pinterest-design-mcp/dist/index.js"],
      "env": {
        "PINTEREST_ACCESS_TOKEN": "<TOKEN>"
      }
    }
  }
}
```

## Biến môi trường

| Biến | Bắt buộc | Ý nghĩa |
| --- | --- | --- |
| `PINTEREST_ACCESS_TOKEN` | Có | Access token Pinterest API v5 |
| `PINTEREST_API_BASE_URL` | Không | Mặc định `https://api.pinterest.com/v5`. Đặt thành URL sandbox khi app còn ở Trial access |

## Cấu trúc mã nguồn

```text
src/
  index.ts            Khởi chạy server qua stdio
  config.ts           Đọc biến môi trường
  pinterestClient.ts  Gọi Pinterest API v5, dịch lỗi HTTP thành hướng xử lý
  pinImage.ts         Chọn cỡ ảnh, tải ảnh từ CDN Pinterest
  pinSummary.ts       Rút gọn dữ liệu pin/board cho agent đọc
  tools.ts            Khai báo các tool MCP
```

Khi phát triển, chạy `npm run dev` để tự build lại khi sửa code. Stdout dành riêng cho giao thức MCP, nên mọi log phải ghi ra stderr (`console.error`).
