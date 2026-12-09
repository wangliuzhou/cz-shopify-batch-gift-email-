export type ShopifyOrder = {
  id: string;
  name: string;
  lineItems: {
    nodes: {
      sku: string | null;
      title: string;
      quantity: number;
    }[];
  };
};

export function toOrderRows(orders: ShopifyOrder[]) {
  return orders.flatMap(order =>
    order.lineItems.nodes.map(item => ({
      orderId: order.id,
      orderNumber: order.name,
      sku: item.sku,
      title: item.title,
      quantity: item.quantity,
    }))
  );
}
