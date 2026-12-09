import { execFileSync } from "node:child_process";
import ExcelJS from "exceljs";
import { toOrderRows } from "../app/services/order-export.ts";

const store = "nestwork-test.myshopify.com";

const query = `
  query ExportLatestOrders {
    orders(first: 3, sortKey: CREATED_AT, reverse: true) {
      nodes {
        id
        name
        lineItems(first: 25) {
          pageInfo { hasNextPage }
          nodes { sku title quantity }
        }
      }
    }
  }
`;

const output = execFileSync(
  "shopify",
  ["app", "execute", "--store", store, "--query", query, "--json", "--no-input"],
  { encoding: "utf8" },
);

const result = JSON.parse(output);
const orders = result.data?.orders?.nodes;

if (result.errors?.length || !Array.isArray(orders)) {
  throw new Error("Shopify 订单查询失败，请查看终端中的错误信息");
}

for (const order of orders) {
  if (order.lineItems.pageInfo.hasNextPage) {
    throw new Error(`订单 ${order.name} 超过 25 行，需要分页读取后才能完整导出`);
  }
}

const rows = toOrderRows(orders);
const workbook = new ExcelJS.Workbook();
const sheet = workbook.addWorksheet("订单明细");

sheet.columns = [
  { header: "订单号", key: "orderNumber", width: 16 },
  { header: "SKU", key: "sku", width: 22 },
  { header: "商品名称", key: "title", width: 36 },
  { header: "数量", key: "quantity", width: 10 },
  { header: "Shopify 订单 ID", key: "orderId", width: 44 },
];

sheet.addRows(rows);
sheet.getRow(1).font = { bold: true };

await workbook.xlsx.writeFile("shopify-orders.xlsx");
console.log(`已生成 shopify-orders.xlsx，共 ${rows.length} 行商品明细`);
