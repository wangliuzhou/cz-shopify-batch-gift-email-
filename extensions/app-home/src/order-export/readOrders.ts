import type {Api} from '@shopify/ui-extensions/admin.app.home.render';
import {collectionPage, kingdeeItems, kingdeeOrders, listOrders, moreSales, orderCollections, orderDetails, refundCollections, relatedFields, relatedOrderQuery, shipmentCollections} from './queries.ts';
import type {Collection} from './queries.ts';

export interface RecordData { [key: string]: unknown }
interface Entity extends RecordData { id: string }
interface Page<T> { nodes: T[]; pageInfo: {hasNextPage: boolean; endCursor: string | null} }
interface ListResult {
  orders: Page<Entity>;
  shop: {ianaTimezone: string};
  currentAppInstallation: {accessScopes: {handle: string}[]};
}
export interface MoneyBag { shopMoney: {amount: string; currencyCode: string}; presentmentMoney: {amount: string; currencyCode: string} }
export interface OrderItem extends Entity {
  sku: string | null; title: string; quantity: number; originalUnitPriceSet: MoneyBag; originalTotalSet: MoneyBag;
  discountedUnitPriceAfterAllDiscountsSet: MoneyBag;
  customAttributes: {key:string;value:string}[];
}
export interface OrderAddress {
  formatted: string[];
  phone: string | null; zip: string | null;
  name: string | null; firstName: string | null; lastName: string | null;
  countryCodeV2: string | null; country: string | null;
  city: string | null; province: string | null; provinceCode: string | null;
}
export interface ExportOrder extends Entity {
  name: string; createdAt: string; processedAt: string; email: string | null; phone: string | null;
  note: string | null; taxesIncluded: boolean; shippingAddress: OrderAddress | null;
  currentShippingPriceSet: MoneyBag;
  lineItems: OrderItem[]; fulfillments: Entity[]; refunds: Entity[]; agreements: Entity[];
}

export type KingdeeItem = Pick<OrderItem, 'sku' | 'title' | 'quantity' | 'originalUnitPriceSet' | 'originalTotalSet' | 'discountedUnitPriceAfterAllDiscountsSet'>;
export type KingdeeOrder = Pick<ExportOrder, 'id' | 'name' | 'note' | 'email' | 'phone' | 'shippingAddress' | 'currentShippingPriceSet'> & {lineItems: KingdeeItem[]};

type QueryApi = Pick<Api, 'query'>;
type QueryError = {message:string; path?: (string | number)[]; extensions?: {code?:string}};
class ShopifyQueryError extends Error {
  readonly errors: QueryError[];
  constructor(errors: QueryError[]) {
    super(errors.map(e => e.message).join('；'));
    this.errors = errors;
  }
}
export async function request<T>(api: QueryApi, query: string, variables: Record<string, unknown>): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    const result = await api.query<T>(query, {variables, version:'2026-10'});
    const errors = result.errors || [];
    if (attempt < 4 && errors.length && errors.every(e => /throttled/i.test(e.message))) {
      await new Promise(resolve => setTimeout(resolve, 1000 * 2 ** attempt));
      continue;
    }
    if (errors.length) throw new ShopifyQueryError(errors);
    if (!result.data) throw new Error('Shopify 没有返回数据。');
    const ext = (result as {extensions?: {search?: {warnings?: {message:string}[]}[]}}).extensions;
    const warnings = ext?.search?.flatMap(entry => entry.warnings || []);
    if (warnings?.length) throw new Error('请检查筛选条件：' + warnings.map(w => w.message).join('；'));
    return result.data;
  }
}

async function readRelated(api: QueryApi, order: Entity, denied: Set<string>) {
  let keys = Object.keys(relatedFields).filter(key => !denied.has(key));
  while (keys.length) {
    try {
      const result = await request<{order:RecordData | null}>(api, relatedOrderQuery(keys), {id:order.id});
      if (!result.order) throw new Error('无法读取订单 ' + order.id);
      Object.assign(order, result.order);
      return;
    } catch (error) {
      if (!(error instanceof ShopifyQueryError)) throw error;
      for (const issue of error.errors) {
        const field = issue.path?.[1] ?? /Access denied for (\w+) field/i.exec(issue.message)?.[1];
        if (typeof field !== 'string' || !keys.includes(field) ||
          !(issue.extensions?.code === 'ACCESS_DENIED' || /access denied|access scope|permission/i.test(issue.message))) throw error;
        denied.add(field);
      }
      keys = keys.filter(key => !denied.has(key));
    }
  }
}
export function cursor<T>(page: Page<T>, previous: string | null) {
  if (!page?.pageInfo || !Array.isArray(page.nodes)) throw new Error('分页数据不完整。');
  if (!page.pageInfo.hasNextPage) return null;
  const next = page.pageInfo.endCursor;
  if (!next || previous === next) throw new Error('Shopify 分页中断，请重新导出。');
  return next;
}

async function collectionNodes<T>(api: QueryApi, type: string, id: string, spec: Collection, initial?: Page<T>) {
  const nodes = initial ? [...initial.nodes] : [];
  let after = initial ? cursor(initial, null) : null;
  if (!initial || after) {
    const query = collectionPage(type, spec);
    do {
      const data = await request<{node: Record<string, Page<T>> | null}>(api, query, {id, after});
      const page = data.node?.[spec.field];
      if (!page) throw new Error('无法读取 ' + type + '.' + spec.field);
      nodes.push(...page.nodes);
      after = cursor(page, after);
    } while (after);
  }
  return nodes;
}

async function readCollection(api: QueryApi, type: string, entity: Entity, spec: Collection) {
  entity[spec.field] = await collectionNodes(api, type, entity.id, spec, entity[spec.field] as Page<Entity> | undefined);
}

function exportFilter(search: string, started: string) {
  const boundary = `created_at:<='${started}'`;
  return search ? '(' + search + ') AND ' + boundary : boundary;
}

export async function* readKingdeeOrders(api: QueryApi, search: string, started: string) {
  type OrderNode = Omit<KingdeeOrder, 'lineItems'> & {lineItems: Page<KingdeeItem>};
  type Result = {shop: {ianaTimezone: string}; orders: Page<OrderNode>};
  const filter = exportFilter(search, started);
  let after: string | null = null;
  do {
    const result: Result = await request(api, kingdeeOrders, {filter, after});
    for (const node of result.orders.nodes) {
      const lineItems = await collectionNodes(api, 'Order', node.id, kingdeeItems, node.lineItems);
      yield {order: {...node, lineItems}, timeZone: result.shop.ianaTimezone};
    }
    after = cursor(result.orders, after);
  } while (after);
}

export async function* readOrders(api: QueryApi, search: string, started: string) {
  const denied = new Set<string>();
  const filter = exportFilter(search, started);
  let after: string | null = null;
  do {
    const result: ListResult = await request(api, listOrders, {filter, after});
    const scopes = new Set(result.currentAppInstallation.accessScopes.map(s => s.handle));
    const specs = orderCollections(scopes);
    const details = orderDetails(specs, scopes);
    for (const {id} of result.orders.nodes) {
      const {order} = await request<{order:ExportOrder | null}>(api, details, {id});
      if (!order) throw new Error('导出期间订单已不可读取：' + id);
      await readRelated(api, order, denied);
      for (const spec of specs) await readCollection(api, 'Order', order, spec);
      for (const refund of order.refunds) {
        for (const spec of refundCollections) await readCollection(api, 'Refund', refund, spec);
      }
      for (const shipment of order.fulfillments) {
        for (const spec of shipmentCollections) await readCollection(api, 'Fulfillment', shipment, spec);
      }
      for (const agreement of order.agreements) {
        let page = agreement.sales as Page<Entity>;
        const sales = [...page.nodes];
        let next = cursor(page, null);
        while (next) {
          const data = await request<{order:{agreements:{nodes:{id:string;sales:Page<Entity>}[]}}}>(api, moreSales, {
            id, agreement:'id:' + agreement.id.split('/').pop(), after:next,
          });
          const match = data.order?.agreements.nodes[0];
          if (match?.id !== agreement.id) throw new Error('订单销售记录分页中断。');
          page = match.sales;
          sales.push(...page.nodes);
          next = cursor(page, next);
        }
        agreement.sales = sales;
      }
      yield {order, timeZone:result.shop.ianaTimezone, denied};
    }
    after = cursor(result.orders, after);
  } while (after);
}
