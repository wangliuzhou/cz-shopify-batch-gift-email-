import {strToU8, zipSync, type Zippable} from 'fflate/browser';
import type {Material} from './materialMappings.ts';
import template from './kingdee-template.json' with {type:'json'};
import {kingdeeCountry} from './kingdeeCountry.ts';
import {kingdeeUnitPrice, shopifyUsdPrice} from './kingdeePrice.ts';
import type {KingdeeOrder} from './readOrders.ts';

const sheetPath = 'xl/worksheets/sheet2.xml';
const sales = {
  first: {
    billType: 'XSDD07_SYS', billName: '分销购销订单', suffix: '.',
    orgCode: '101', orgName: '深圳市巢匠科技有限公司', customerCode: 'IN101014', customerName: '香港大象機器人有限公司',
  },
  second: {
    billType: 'XSDD04', billName: '海外C端销售订单', suffix: '',
    orgCode: '102', orgName: '香港大象機器人有限公司', customerCode: 'MCSF003', customerName: '巢匠 Shopify',
  },
};
type Cells = [string, string | number | null | undefined][];
function xmlText(value: string) {
  return value.replace(/_x([0-9a-f]{4})_/gi, '_x005F_x$1_')
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '')
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function cell(column: string, row: number, value: string | number | null | undefined) {
  if (value == null || value === '') return '';
  if (typeof value === 'number') return `<c r="${column}${row}"><v>${value}</v></c>`;
  if (value.length > 32767) throw new Error('金蝶模板单元格 ' + column + row + ' 超出长度限制。');
  return `<c r="${column}${row}" t="inlineStr"><is><t xml:space="preserve">${xmlText(value)}</t></is></c>`;
}

export class KingdeeWorkbook {
  private rows: string[] = [];
  private heads = 0;
  unmappedMaterialRows = 0;
  unmappedCountryOrders = 0;
  missingPhoneOrders = 0;
  missingUsdPriceRows = 0;
  private sale: keyof typeof sales;

  private materialsBySku: ReadonlyMap<string, Material>;

  constructor(sale: keyof typeof sales, materialsBySku: ReadonlyMap<string, Material>) {
    this.sale = sale;
    this.materialsBySku = materialsBySku;
  }

  private addLine(header: Cells, material: {code: string; name: string} | undefined,
    quantity: number, price: number | string | undefined, deliveryDate: string, note?: string) {
    const lineIndex = this.rows.length;
    const row = lineIndex + 3;
    if (row > 1048576) throw new Error('金蝶明细超过 Excel 行数上限，请缩小导出范围。');
    const org = sales[this.sale].orgCode;
    const gift = price == null ? undefined : Number(price) === 0 ? 'TRUE' : 'FALSE';
    const values: Cells = [...header, ['DH', 154000 + lineIndex], ['DJ', '标准产品'], ['DQ', material?.code], ['DR', material?.name],
      ['DW', 'Pcs'], ['DX', 'Pcs'], ['EC', quantity], ['ED', quantity], ['EE', 'Pcs'], ['EF', 'Pcs'],
      ['EH', price], ['EI', gift], ['EV', deliveryDate], ['EW', org], ['EY', org], ['FA', org],
      ['FC', '业务组织'], ['FD', org], ['FT', note], ['FU', '弱预留'], ['FZ', quantity],
      ['GA', 'Pcs'], ['GC', quantity], ['GD', quantity], ['GJ', '销售单位'],
      ['GP', 'FALSE'], ['GV', 'FALSE']];
    this.rows.push(`<row r="${row}">${values.map(([key, value]) => cell(key, row, value)).join('')}</row>`);
  }

  add(order: KingdeeOrder, exportDate: string) {
    const terms = sales[this.sale];
    const isSecond = this.sale === 'second';
    const freight = isSecond ? shopifyUsdPrice(order.currentShippingPriceSet) : undefined;
    const includeFreight = isSecond && freight !== 0;
    if (!order.lineItems.length && !includeFreight) return;
    const orderIndex = this.heads++;
    const totalQuantity = order.lineItems.reduce((sum, item) => sum + item.quantity, 0);
    const address = order.shippingAddress;
    const phone = address?.phone?.trim() || order.phone?.trim();
    if (!phone) this.missingPhoneOrders++;
    const shippingAddress = address?.formatted.join(' ');
    const recipient = address?.name || [address?.firstName, address?.lastName].filter(Boolean).join(' ');
    const country = kingdeeCountry(address);
    if (!country) this.unmappedCountryOrders++;
    const basicInfo: Cells = [
      ['B', terms.billType], ['C', terms.billName], ['D', order.name + terms.suffix],
      ['E', exportDate], ['F', terms.orgCode], ['G', terms.orgName],
      ['H', country?.code], ['I', country?.name], ['J', terms.customerCode], ['L', terms.customerCode], ['M', terms.customerName],
      ['R', '102'],
      ['T', 'BMCJ002.01.03.02'], ['U', '数字营销'], ['X', '00648_GW0323_335713'], ['Y', '杜幸'],
      ['AA', terms.customerCode], ['AE', terms.customerCode], ['AL', 'FALSE'],
      ['AM', order.note], ['AP', shippingAddress], ['AS', recipient], ['AT', order.name],
      ['AV', 'FALSE'], ['BA', country?.code], ['BB', country?.name],
      ['BC', isSecond ? undefined : 'TRUE'], ['BE', 'FALSE'], ['BR', phone],
      ['BS', address?.zip], ['BW', order.email],
    ];
    // The finance record belongs to the order and is written once.
    const firstLine: Cells = [
      ['A', 200201 + orderIndex], ...basicInfo, ['CD', 129100 + orderIndex],
      ['CE', 'PRE007'], ['CF', '美元'], ['CG', '001'], ['CH', '预收100%'],
      ['CI', 'TRUE'], ['CL', 'TRUE'], ['CQ', 'HLTX01_SYS'], ['CU', 'FALSE'],
    ];
    for (const [index, item] of order.lineItems.entries()) {
      const material = this.materialsBySku.get(item.sku?.trim() ?? '');
      if (!material) this.unmappedMaterialRows++;
      const price = isSecond ? shopifyUsdPrice(item.discountedUnitPriceAfterAllDiscountsSet)
        : kingdeeUnitPrice(item, totalQuantity === 1 && item.quantity === 1, order.currentShippingPriceSet);
      if (price == null) this.missingUsdPriceRows++;
      const note = [item.sku && 'SKU: ' + item.sku, item.title].filter(Boolean).join(' · ');
      this.addLine(index === 0 ? firstLine : [], material, item.quantity, price, exportDate, note);
    }
    if (includeFreight) {
      if (freight == null) this.missingUsdPriceRows++;
      this.addLine(order.lineItems.length ? [] : firstLine, {code: '800001', name: '运费'}, 1, freight, exportDate);
    }
  }

  bytes() {
    const files: Zippable = {};
    for (const [path, contents] of Object.entries(template)) {
      const xml = path === sheetPath
        ? contents.replace('ref="A1:JL2"', 'ref="A1:JL' + (this.rows.length + 2) + '"')
          .replace('</sheetData>', () => this.rows.join('') + '</sheetData>')
        : contents;
      files[path] = strToU8(xml);
    }
    return zipSync(files);
  }
}
