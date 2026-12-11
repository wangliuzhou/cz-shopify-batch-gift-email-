import type {Api} from '@shopify/ui-extensions/admin.app.home.render';
import {readKingdeeOrders, readOrders} from './order-export/readOrders.ts';
import {NativeWorkbook} from './order-export/nativeWorkbook.ts';
import {KingdeeWorkbook} from './order-export/kingdeeWorkbook.ts';
import {loadMaterialMappings} from './order-export/materialMappings.ts';

function download(bytes: Uint8Array, filename: string) {
  const chunks: string[] = [];
  const size = 3 * 8192;
  for (let offset = 0; offset < bytes.length; offset += size) {
    chunks.push(btoa(String.fromCharCode(...bytes.subarray(offset, offset + size))));
  }
  return {filename, href:'data:application/vnd.openxmlformats-officedocument.spreadsheetml.sheet;base64,' + chunks.join('')};
}

type ExportApi = Pick<Api, 'query'>;
type Progress = (orders: number, rows: number) => void;

function checkRowCount(rows: number) {
  if (rows > 1048574) throw new Error('商品明细超过 Excel 行数上限，请缩小导出范围。');
}

function fileStamp(started: string) {
  return started.slice(0,19).replace(/:/g, '-');
}

export async function generateNativeExcel(api: ExportApi, filter = '', onProgress?: Progress) {
  const started = new Date().toISOString();
  const native = new NativeWorkbook();
  let orderCount = 0;
  let rowCount = 0;
  let unavailable: string[] = [];
  for await (const {order, denied} of readOrders(api, filter, started)) {
    unavailable = [...denied];
    rowCount += order.lineItems.length;
    checkRowCount(rowCount);
    native.add(order);
    orderCount++;
    onProgress?.(orderCount, rowCount);
  }
  if (!orderCount) return null;
  return {orderCount, rowCount, unavailable,
    native:download(await native.bytes(), 'shopify-orders-' + fileStamp(started) + '.xlsx')};
}

export async function generateKingdeeExcel(api: ExportApi, filter = '', onProgress?: Progress) {
  const started = new Date().toISOString();
  const {materials} = await loadMaterialMappings(api);
  const firstSale = new KingdeeWorkbook('first', materials);
  const secondSale = new KingdeeWorkbook('second', materials);
  let exportDate: string | undefined;
  let orderCount = 0;
  let rowCount = 0;
  for await (const {order, timeZone} of readKingdeeOrders(api, filter, started)) {
    rowCount += order.lineItems.length;
    checkRowCount(rowCount);
    exportDate ??= new Intl.DateTimeFormat('zh-CN', {
      timeZone, year: 'numeric', month: 'numeric', day: 'numeric',
    }).format(new Date(started));
    firstSale.add(order, exportDate);
    secondSale.add(order, exportDate);
    orderCount++;
    onProgress?.(orderCount, rowCount);
  }
  if (!orderCount) return null;
  const stamp = fileStamp(started);
  return {orderCount, rowCount, unmappedMaterialRows:firstSale.unmappedMaterialRows,
    unmappedCountryOrders:Math.max(firstSale.unmappedCountryOrders, secondSale.unmappedCountryOrders),
    missingPhoneOrders:Math.max(firstSale.missingPhoneOrders, secondSale.missingPhoneOrders),
    missingUsdPriceRows:firstSale.missingUsdPriceRows,
    secondMissingUsdPriceRows:secondSale.missingUsdPriceRows,
    kingdee:download(firstSale.bytes(), '第一笔-深圳巢匠到香港大象-' + stamp + '.xlsx'),
    kingdeeSecond:download(secondSale.bytes(), '第二笔-香港大象到巢匠Shopify-' + stamp + '.xlsx'),
  };
}
