import type {MoneyBag, KingdeeItem} from './readOrders.ts';

function usdAmount(bag: MoneyBag | undefined) {
  const amount = [bag?.shopMoney, bag?.presentmentMoney].find(money => money?.currencyCode === 'USD')?.amount;
  return amount != null && /^-?\d+(\.\d+)?$/.test(amount) ? amount : undefined;
}

function excelPrice(exact: string) {
  // Excel numbers have at most 15 significant digits.
  return exact.replace(/[-.]/g, '').replace(/^0+/, '').length > 15 ? exact : Number(exact);
}

export function shopifyUsdPrice(bag: MoneyBag | undefined) {
  const amount = usdAmount(bag);
  if (amount != null) return excelPrice(amount);
  // Free shipping and free items have zero value in USD as well.
  const zero = /^0+(\.0+)?$/;
  if (zero.test(bag?.shopMoney?.amount ?? '') && zero.test(bag?.presentmentMoney?.amount ?? '')) return 0;
  return undefined;
}

export function kingdeeUnitPrice(item: KingdeeItem, singleUnit: boolean, freight: MoneyBag) {
  const product = usdAmount(singleUnit ? item.originalTotalSet : item.originalUnitPriceSet);
  const shipping = singleUnit ? usdAmount(freight) : '0';
  if (product == null || shipping == null) return undefined;

  // Add at the input precision. Multiplication by 95/100 adds two decimal places.
  const amounts = [product, shipping].map(amount => amount.split('.'));
  const places = Math.max(...amounts.map(([, fraction = '']) => fraction.length));
  const total = amounts.reduce((sum, [whole, fraction = '']) =>
    sum + BigInt(whole + fraction.padEnd(places, '0')), BigInt(0));
  const discounted = total * BigInt(95);
  const digits = discounted.toString().replace('-', '').padStart(places + 3, '0');
  const split = digits.length - places - 2;
  const fraction = digits.slice(split).replace(/0+$/, '');
  const exact = (discounted < 0 ? '-' : '') + digits.slice(0, split) + (fraction ? '.' + fraction : '');
  return excelPrice(exact);
}
