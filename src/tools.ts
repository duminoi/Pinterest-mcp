/**
 * Khai báo các tool MCP. Mô tả tool viết bằng tiếng Anh vì đó là phần agent đọc để
 * quyết định gọi tool nào; phần code và thông báo lỗi giữ tiếng Việt như phần còn lại của dự án.
 */

import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import { z } from "zod";

import { DEFAULT_PAGE_SIZE, MAX_PAGE_SIZE, type Pin, type PinterestClient } from "./pinterestClient.js";
import { DEFAULT_IMAGE_SIZE, PIN_IMAGE_SIZES, downloadPinImage, pickImageUrl, type PinImageSize } from "./pinImage.js";
import { summarizeBoard, summarizePin } from "./pinSummary.js";

/** Giới hạn số ảnh trong một lần xem moodboard: mỗi ảnh tốn khá nhiều token của agent. */
const MAX_MOODBOARD_IMAGES = 12;
const DEFAULT_MOODBOARD_IMAGES = 6;

type ToolContent = CallToolResult["content"];

const pagingShape = {
  page_size: z
    .number()
    .int()
    .min(1)
    .max(MAX_PAGE_SIZE)
    .optional()
    .describe(`Items per page (default ${DEFAULT_PAGE_SIZE}, max ${MAX_PAGE_SIZE}).`),
  bookmark: z.string().optional().describe("Pagination cursor: pass the `bookmark` returned by the previous call to get the next page."),
};

const imageSizeSchema = z
  .enum(PIN_IMAGE_SIZES)
  .optional()
  .describe(`Image size to fetch (default "${DEFAULT_IMAGE_SIZE}"). Use "1200x" or "originals" to inspect fine details like typography.`);

export function registerTools(server: McpServer, pinterest: PinterestClient): void {
  server.registerTool(
    "list_boards",
    {
      title: "List Pinterest boards",
      description:
        "List the boards of the connected Pinterest account. Start here to find boards that collect website/UI design references, then use list_board_pins or view_board_moodboard.",
      inputSchema: pagingShape,
      annotations: { readOnlyHint: true, openWorldHint: true },
    },
    async ({ page_size, bookmark }) =>
      runTool(async () => {
        const page = await pinterest.listBoards({ pageSize: page_size, bookmark });
        return [jsonText({ boards: page.items.map(summarizeBoard), bookmark: page.bookmark })];
      }),
  );

  server.registerTool(
    "list_board_sections",
    {
      title: "List sections of a board",
      description: "List the sections inside a board (e.g. 'Landing pages', 'Dashboards'), to narrow pins down with list_board_pins.",
      inputSchema: { board_id: z.string().describe("Board id from list_boards."), ...pagingShape },
      annotations: { readOnlyHint: true, openWorldHint: true },
    },
    async ({ board_id, page_size, bookmark }) =>
      runTool(async () => {
        const page = await pinterest.listBoardSections(board_id, { pageSize: page_size, bookmark });
        return [jsonText({ sections: page.items, bookmark: page.bookmark })];
      }),
  );

  server.registerTool(
    "list_board_pins",
    {
      title: "List pins in a board",
      description:
        "List pins (design references) in a board, optionally limited to one section. Returns text metadata and image URLs only; use get_pin or view_board_moodboard to actually see the images.",
      inputSchema: {
        board_id: z.string().describe("Board id from list_boards."),
        section_id: z.string().optional().describe("Optional section id from list_board_sections."),
        ...pagingShape,
      },
      annotations: { readOnlyHint: true, openWorldHint: true },
    },
    async ({ board_id, section_id, page_size, bookmark }) =>
      runTool(async () => {
        const pageRequest = { pageSize: page_size, bookmark };
        const page = section_id
          ? await pinterest.listBoardSectionPins(board_id, section_id, pageRequest)
          : await pinterest.listBoardPins(board_id, pageRequest);
        return [jsonText({ pins: page.items.map(summarizePin), bookmark: page.bookmark })];
      }),
  );

  server.registerTool(
    "search_my_pins",
    {
      title: "Search the account's own pins",
      description:
        "Keyword search over the connected account's OWN saved pins (Pinterest API does not allow searching all of Pinterest). Good for queries like 'pricing page', 'dark dashboard', 'portfolio'.",
      inputSchema: { query: z.string().min(1).describe("Search keywords."), ...pagingShape },
      annotations: { readOnlyHint: true, openWorldHint: true },
    },
    async ({ query, page_size, bookmark }) =>
      runTool(async () => {
        const page = await pinterest.searchOwnPins(query, { pageSize: page_size, bookmark });
        return [jsonText({ pins: page.items.map(summarizePin), bookmark: page.bookmark })];
      }),
  );

  server.registerTool(
    "get_pin",
    {
      title: "Get a pin with its image",
      description:
        "Get one pin's details and, by default, the image itself so you can study the layout, colors, typography and components of the design.",
      inputSchema: {
        pin_id: z.string().describe("Pin id."),
        include_image: z.boolean().optional().describe("Attach the image (default true)."),
        image_size: imageSizeSchema,
      },
      annotations: { readOnlyHint: true, openWorldHint: true },
    },
    async ({ pin_id, include_image, image_size }) =>
      runTool(async () => {
        const pin = await pinterest.getPin(pin_id);
        const content: ToolContent = [jsonText({ pin: summarizePin(pin) })];
        if (include_image !== false) {
          content.push(...(await buildImageContent([pin], image_size ?? DEFAULT_IMAGE_SIZE)));
        }
        return content;
      }),
  );

  server.registerTool(
    "view_board_moodboard",
    {
      title: "View a board as a moodboard",
      description: `Fetch the images of the first pins in a board (or section) at once, to grasp the overall visual direction. Up to ${MAX_MOODBOARD_IMAGES} images; each image costs context, so keep the count small.`,
      inputSchema: {
        board_id: z.string().describe("Board id from list_boards."),
        section_id: z.string().optional().describe("Optional section id from list_board_sections."),
        image_count: z
          .number()
          .int()
          .min(1)
          .max(MAX_MOODBOARD_IMAGES)
          .optional()
          .describe(`Number of images (default ${DEFAULT_MOODBOARD_IMAGES}).`),
        image_size: imageSizeSchema,
        bookmark: pagingShape.bookmark,
      },
      annotations: { readOnlyHint: true, openWorldHint: true },
    },
    async ({ board_id, section_id, image_count, image_size, bookmark }) =>
      runTool(async () => {
        const pageRequest = { pageSize: image_count ?? DEFAULT_MOODBOARD_IMAGES, bookmark };
        const page = section_id
          ? await pinterest.listBoardSectionPins(board_id, section_id, pageRequest)
          : await pinterest.listBoardPins(board_id, pageRequest);

        const content: ToolContent = [jsonText({ pins: page.items.map(summarizePin), bookmark: page.bookmark })];
        content.push(...(await buildImageContent(page.items, image_size ?? DEFAULT_IMAGE_SIZE)));
        return content;
      }),
  );
}

/**
 * Tải ảnh song song; mỗi ảnh đi kèm một dòng chú thích pin id để agent biết ảnh nào thuộc pin nào.
 * Ảnh lỗi được thay bằng một dòng báo lỗi chứ không làm hỏng cả kết quả.
 */
async function buildImageContent(pins: Pin[], imageSize: PinImageSize): Promise<ToolContent> {
  const downloads = await Promise.all(
    pins.map(async (pin) => {
      const imageUrl = pickImageUrl(pin, imageSize);
      if (!imageUrl) {
        return { pin, result: { error: "Pin không có ảnh (có thể là pin video hoặc pin đã bị xoá ảnh)." } };
      }
      return { pin, result: await downloadPinImage(imageUrl) };
    }),
  );

  const content: ToolContent = [];
  for (const { pin, result } of downloads) {
    if ("error" in result) {
      content.push({ type: "text", text: `Pin ${pin.id}: ${result.error}` });
      continue;
    }
    content.push({ type: "text", text: `Ảnh của pin ${pin.id}${pin.title ? ` — ${pin.title}` : ""}:` });
    content.push({ type: "image", data: result.base64Data, mimeType: result.mimeType });
  }
  return content;
}

function jsonText(value: unknown): ToolContent[number] {
  return { type: "text", text: JSON.stringify(value, null, 2) };
}

/** Bắt mọi lỗi và trả về dạng `isError` để agent đọc được nguyên nhân thay vì nhận lỗi giao thức. */
async function runTool(produceContent: () => Promise<ToolContent>): Promise<CallToolResult> {
  try {
    return { content: await produceContent() };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return { isError: true, content: [{ type: "text", text: message }] };
  }
}
