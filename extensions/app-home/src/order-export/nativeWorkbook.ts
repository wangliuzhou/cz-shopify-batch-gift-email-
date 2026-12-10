import writeExcelFile, {type Row} from 'write-excel-file/universal-single-thread';
import type {ExportOrder} from './readOrders.ts';

type Scalar = string | number | boolean | null;
type FlatRow = Record<string, Scalar>;
const primaryColumns = new Map([
  ['order.name', '订单号'], ['lineItem.sku', 'SKU'], ['lineItem.title', '商品名称'],
  ['lineItem.quantity', '数量'], ['order.id', 'Shopify 订单 ID'],
]);

function flatten(target: FlatRow, path: string, value: unknown) {
  if (value === null || value === undefined) {
    target[path] = null;
  } else if (Array.isArray(value)) {
    if (!value.length) target[path] = '[]';
    value.forEach((entry, index) => flatten(target, path + '[' + index + ']', entry));
  } else if (typeof value === 'object') {
    for (const [key, entry] of Object.entries(value)) flatten(target, path + '.' + key, entry);
  } else if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') {
    if (typeof value === 'string' && value.length > 32767) throw new Error(path + ' 超过 Excel 单元格长度限制。');
    target[path] = value;
  }
}

export class NativeWorkbook {
  private columns = new Map([...primaryColumns.keys()].map((key, index) => [key, index]));
  private rows: Row[] = [];

  add(order: ExportOrder) {
    const {lineItems, ...header} = order;
    const orderCells: FlatRow = {};
    for (const [key, value] of Object.entries(header)) flatten(orderCells, 'order.' + key, value);
    for (const item of lineItems) {
      const cells: FlatRow = {...orderCells};
      flatten(cells, 'lineItem', item);
      const row: Row = [];
      for (const [field, value] of Object.entries(cells)) {
        let index = this.columns.get(field);
        if (index === undefined) {
          index = this.columns.size;
          if (index >= 16384) throw new Error('拉平后的字段超过 Excel 的列数上限，请缩小范围。');
          this.columns.set(field, index);
        }
        row[index] = value;
      }
      this.rows.push(row);
    }
  }

  async bytes() {
    const names = [...this.columns.keys()].map(key => primaryColumns.get(key) ?? key);
    const header = names.map(value => ({value, fontWeight:'bold' as const}));
    const buffer = await writeExcelFile([header, ...this.rows], {
      sheet:'订单明细', stickyRowsCount:1, stickyColumnsCount:2,
      columns:names.map(name => ({width:Math.min(60, Math.max(16, name.length + 4))})),
    }).toArrayBuffer();
    return new Uint8Array(buffer);
  }
}
