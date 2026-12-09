import writeExcelFile from 'write-excel-file/universal-single-thread';
import type {Row} from 'write-excel-file/universal-single-thread';
import type {Api} from '@shopify/ui-extensions/admin.app.home.render';
import {toOrderRows, type ShopifyOrder} from '../../../app/services/order-export';

const ORDERS = `query ExportOrders($after: String, $filter: String!) {
  orders(first: 20, after: $after, sortKey: CREATED_AT, query: $filter) {
    pageInfo { hasNextPage endCursor }
    nodes {
      id name
      lineItems(first: 20) {
        pageInfo { hasNextPage endCursor }
        nodes { sku title quantity }
      }
    }
  }
}`;

const ITEMS = `query ExportOrderItems($id: ID!, $after: String!) {
  order(id: $id) {
    lineItems(first: 100, after: $after) {
      pageInfo { hasNextPage endCursor }
      nodes { sku title quantity }
    }
  }
}`;

interface PageInfo {
  hasNextPage: boolean;
  endCursor: string | null;
}

type OrderItems = ShopifyOrder['lineItems'] & {pageInfo: PageInfo};
type ExportOrder = ShopifyOrder & {lineItems: OrderItems};

function nextCursor(info: PageInfo, previous: string | null) {
  if (!info.hasNextPage) return null;
  if (!info.endCursor || info.endCursor === previous) throw new Error('订单分页不完整，请重新生成。');
  return info.endCursor;
}

async function query<Data>(api: Api, operation: string, variables: Record<string, unknown>) {
  const result = await api.query<Data>(operation, {variables, version: '2026-10'});
  if (result.errors?.length) throw new Error(result.errors.map(error => error.message).join('；'));
  if (!result.data) throw new Error('Shopify 没有返回订单数据。');
  return result.data;
}

function downloadHref(buffer: ArrayBuffer) {
  const bytes = new Uint8Array(buffer);
  const chunks: string[] = [];
  const chunkSize = 3 * 8192;
  for (let offset = 0; offset < bytes.length; offset += chunkSize) {
    const part = bytes.subarray(offset, offset + chunkSize);
    chunks.push(btoa(String.fromCharCode(...part)));
  }
  return 'data:application/vnd.openxmlformats-officedocument.spreadsheetml.sheet;base64,' + chunks.join('');
}

export async function generateOrderExcel(api: Api) {
  const headers = ['订单号', 'SKU', '商品名称', '数量', 'Shopify 订单 ID'];
  const sheet: Row[] = [headers.map(value => ({value, fontWeight: 'bold'}))];
  const started = new Date().toISOString();
  const filter = `created_at:<='${started}'`;
  let orderCount = 0;
  let after: string | null = null;

  do {
    const {orders} = await query<{orders: {nodes: ExportOrder[]; pageInfo: PageInfo}}>(
      api, ORDERS, {after, filter},
    );
    for (const order of orders.nodes) {
      let itemCursor = nextCursor(order.lineItems.pageInfo, null);
      while (itemCursor) {
        const page = await query<{order: {lineItems: OrderItems} | null}>(api, ITEMS, {id: order.id, after: itemCursor});
        if (!page.order) throw new Error(`无法继续读取订单 ${order.name}，请重新生成。`);
        order.lineItems.nodes.push(...page.order.lineItems.nodes);
        itemCursor = nextCursor(page.order.lineItems.pageInfo, itemCursor);
      }
      for (const row of toOrderRows([order])) {
        if (sheet.length >= 1048576) throw new Error('商品明细超出单个 Excel 工作表的行数限制。');
        sheet.push([row.orderNumber, row.sku, row.title, row.quantity, row.orderId]);
      }
      orderCount++;
    }
    after = nextCursor(orders.pageInfo, after);
  } while (after);

  if (!orderCount) return null;
  const buffer = await writeExcelFile(sheet, {
    sheet: '订单明细',
    columns: [16, 22, 36, 10, 44].map(width => ({width})),
  }).toArrayBuffer();
  return {
    href: downloadHref(buffer),
    filename: `shopify-orders-${started.slice(0, 19).replace(/:/g, '-')}.xlsx`,
    orderCount,
    rowCount: sheet.length - 1,
  };
}
