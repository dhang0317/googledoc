import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { z } from "zod";

const PROJECT_ID = process.env.FIREBASE_PROJECT_ID || "inventory-a86f7";
const COLLECTION = process.env.FIREBASE_COLLECTION || "docs";
const FIRESTORE_BASE = `https://firestore.googleapis.com/v1/projects/${PROJECT_ID}/databases/(default)/documents/${COLLECTION}`;

function normalizeUrl(rawUrl) {
  const trimmed = String(rawUrl || "").trim();
  if (!trimmed) return "";
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  return "https://" + trimmed;
}

function fromFirestoreDoc(doc) {
  const id = doc.name.split("/").pop();
  const f = doc.fields || {};
  return {
    id,
    name: f.name?.stringValue || "",
    url: f.url?.stringValue || "",
    category: f.category?.stringValue || "",
    note: f.note?.stringValue || "",
    order: f.order?.integerValue !== undefined ? Number(f.order.integerValue) : (f.order?.doubleValue ?? 0),
    createdAt: f.createdAt?.integerValue !== undefined ? Number(f.createdAt.integerValue) : 0,
  };
}

function toFirestoreFields(item) {
  return {
    fields: {
      name: { stringValue: String(item.name || "") },
      url: { stringValue: String(item.url || "") },
      category: { stringValue: String(item.category || "") },
      note: { stringValue: String(item.note || "") },
      order: { integerValue: String(Math.trunc(item.order ?? 0)) },
      createdAt: { integerValue: String(Math.trunc(item.createdAt ?? Date.now())) },
    },
  };
}

async function fetchAllDocs() {
  const docs = [];
  let pageToken = "";
  do {
    const url = pageToken
      ? `${FIRESTORE_BASE}?pageSize=100&pageToken=${encodeURIComponent(pageToken)}`
      : `${FIRESTORE_BASE}?pageSize=100`;
    const res = await fetch(url);
    if (!res.ok) {
      throw new Error(`Firestore 讀取失敗 (HTTP ${res.status}): ${await res.text()}`);
    }
    const data = await res.json();
    if (Array.isArray(data.documents)) {
      docs.push(...data.documents.map(fromFirestoreDoc));
    }
    pageToken = data.nextPageToken || "";
  } while (pageToken);

  docs.sort((a, b) => a.order - b.order || b.createdAt - a.createdAt);
  return docs;
}

async function upsertDoc(docId, item) {
  const url = `${FIRESTORE_BASE}/${encodeURIComponent(docId)}`;
  const res = await fetch(url, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(toFirestoreFields(item)),
  });
  if (!res.ok) {
    throw new Error(`Firestore 寫入失敗 (HTTP ${res.status}): ${await res.text()}`);
  }
  return res.json();
}

async function removeDoc(docId) {
  const url = `${FIRESTORE_BASE}/${encodeURIComponent(docId)}`;
  const res = await fetch(url, { method: "DELETE" });
  if (!res.ok) {
    throw new Error(`Firestore 刪除失敗 (HTTP ${res.status}): ${await res.text()}`);
  }
}

function createServer() {
  const server = new McpServer({
    name: "docs-hub-mcp",
    version: "1.0.0",
  });

  server.tool(
    "get_import_format",
    "取得批次匯入連結到 Docs Hub 的格式說明、必填/選填欄位，以及目前現有的分類分頁。當使用者想要匯入連結但還沒提供內容，或詢問需要填什麼資料時，請先呼叫此工具並將格式清楚提醒使用者。",
    {},
    async () => {
      let existingCategories = [];
      try {
        const docs = await fetchAllDocs();
        existingCategories = [...new Set(docs.map((d) => d.category.trim()).filter(Boolean))];
      } catch {
        // ignore
      }

      const catHint = existingCategories.length > 0
        ? `目前現有分類分頁：${existingCategories.join("、")}`
        : "目前尚未建立任何分類分頁（輸入新分類名稱就會自動建立對應分頁）";

      const guide = [
        "### 批次匯入 Google 文件連結 — 需要填入的內容與格式",
        "",
        "**必填欄位：**",
        "1. **文件名稱 (`name`)**：顯示在卡片上的標題（例如：`期末報告`）",
        "2. **網址 (`url`)**：Google Docs / Sheets / Slides / Forms / Drive 連結（例如：`https://docs.google.com/document/d/...`）",
        "",
        "**選填欄位：**",
        "3. **分類 (`category`)**：會自動變成頂部的分類分頁（留空則只在「全部」中顯示）",
        "4. **備註 (`note`)**：簡短補充說明（可留空）",
        "",
        catHint,
        "",
        "**你可以直接用以下任一種格式一次貼給我：**",
        "```text",
        "期末報告 | https://docs.google.com/document/d/xxx | 課業 | 下週五交",
        "讀書筆記 | https://docs.google.com/document/d/yyy | 筆記",
        "預算表 | https://docs.google.com/spreadsheets/d/zzz | 工作 | Q1",
        "```",
        "（或者直接貼清單、表格、JSON 都可以，我會自動幫你整理並一次匯入！）",
      ].join("\n");

      return { content: [{ type: "text", text: guide }] };
    }
  );

  server.tool(
    "bulk_import_docs",
    "一次批次匯入多個 Google 文件連結到 Docs Hub (Firebase Firestore)。【重要提醒】：在呼叫此工具前，如果使用者尚未提供完整資料或漏填必填欄位，請務必先提醒使用者需要填入的內容——必填：「文件名稱 (name)」、「網址 (url)」；選填：「分類 (category，對應分頁)」、「備註 (note)」，並附上範例格式。",
    {
      items: z
        .array(
          z.object({
            name: z.string().min(1).describe("【必填】文件名稱"),
            url: z.string().min(1).describe("【必填】Google Document 或其他網址"),
            category: z.string().optional().default("").describe("【選填】分類名稱（會顯示為頂部分頁）"),
            note: z.string().optional().default("").describe("【選填】備註說明"),
          })
        )
        .min(1)
        .describe("要批次匯入的文件清單"),
      skipDuplicates: z
        .boolean()
        .optional()
        .default(true)
        .describe("是否略過已存在相同網址的文件（預設 true）"),
    },
    async ({ items, skipDuplicates }) => {
      const existing = await fetchAllDocs();
      const existingUrls = new Set(existing.map((d) => normalizeUrl(d.url)));
      const minOrder = existing.reduce((min, d) => (d.order < min ? d.order : min), 0);

      const imported = [];
      const skipped = [];
      const failed = [];
      const toInsert = [];

      for (const raw of items) {
        const name = raw.name.trim();
        const url = normalizeUrl(raw.url);
        const category = (raw.category || "").trim();
        const note = (raw.note || "").trim();

        if (!name || !url) {
          failed.push({ item: raw, reason: "缺少必填的文件名稱或網址" });
          continue;
        }
        if (skipDuplicates && existingUrls.has(url)) {
          skipped.push({ name, url, reason: "網址已存在" });
          continue;
        }
        existingUrls.add(url);
        toInsert.push({ name, url, category, note });
      }

      const baseOrder = minOrder - toInsert.length;
      const now = Date.now();

      for (let i = 0; i < toInsert.length; i++) {
        const entry = toInsert[i];
        const docId = `doc-${now + i}-${Math.random().toString(36).slice(2, 6)}`;
        try {
          await upsertDoc(docId, {
            ...entry,
            order: baseOrder + i,
            createdAt: now + i,
          });
          imported.push({ id: docId, ...entry });
        } catch (err) {
          failed.push({ item: entry, reason: err.message });
        }
      }

      return {
        content: [
          {
            type: "text",
            text: JSON.stringify(
              {
                importedCount: imported.length,
                skippedCount: skipped.length,
                failedCount: failed.length,
                imported,
                skipped,
                failed,
              },
              null,
              2
            ),
          },
        ],
      };
    }
  );

  server.tool(
    "list_docs",
    "列出目前 Docs Hub 中已儲存的所有文件與分類，方便檢查重複或查看現有分類。",
    {
      category: z.string().optional().describe("選填：只列出指定分類的文件"),
    },
    async ({ category }) => {
      const all = await fetchAllDocs();
      const filtered = category
        ? all.filter((d) => d.category.trim() === category.trim())
        : all;
      const categories = [...new Set(all.map((d) => d.category.trim()).filter(Boolean))];

      return {
        content: [
          {
            type: "text",
            text: JSON.stringify(
              {
                total: filtered.length,
                categories,
                docs: filtered,
              },
              null,
              2
            ),
          },
        ],
      };
    }
  );

  server.tool(
    "delete_doc",
    "依文件 ID 刪除 Docs Hub 中的單筆文件。",
    {
      id: z.string().min(1).describe("要刪除的文件 ID（可由 list_docs 取得）"),
    },
    async ({ id }) => {
      await removeDoc(id);
      return {
        content: [{ type: "text", text: `已刪除文件：${id}` }],
      };
    }
  );

  server.prompt(
    "import_docs_guide",
    "引導使用者提供 Google 文件連結清單並一次批次匯入到 Docs Hub",
    {},
    async () => ({
      messages: [
        {
          role: "user",
          content: {
            type: "text",
            text: "我想一次匯入很多 Google 文件連結到我的 Docs Hub。請先呼叫 `get_import_format` 查看現有分類，並清楚提醒我需要填入哪些必填與選填內容、以及建議的輸入格式，等我貼上清單後再幫我用 `bulk_import_docs` 一次匯入。",
          },
        },
      ],
    })
  );

  return server;
}

function setCors(res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, DELETE, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, Accept, Mcp-Session-Id, Authorization");
}

export default async function handler(req, res) {
  setCors(res);

  if (req.method === "OPTIONS") {
    res.status(204).end();
    return;
  }

  if (req.method === "GET") {
    res.status(200).json({
      ok: true,
      name: "docs-hub-mcp",
      version: "1.0.0",
      protocol: "MCP Streamable HTTP",
      endpoint: "/api/mcp",
    });
    return;
  }

  if (req.method !== "POST") {
    res.status(405).json({ error: "Method Not Allowed" });
    return;
  }

  try {
    const server = createServer();
    const transport = new StreamableHTTPServerTransport({
      sessionIdGenerator: undefined,
      enableJsonResponse: true,
    });

    res.on("close", () => {
      transport.close();
      server.close();
    });

    await server.connect(transport);
    await transport.handleRequest(req, res, req.body);
  } catch (err) {
    console.error("MCP HTTP Error:", err);
    if (!res.headersSent) {
      res.status(500).json({
        jsonrpc: "2.0",
        error: { code: -32603, message: err.message || "Internal server error" },
        id: null,
      });
    }
  }
}
