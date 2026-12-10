export const filterLabels: Record<string, string> = {
  name: '订单号', sku: 'SKU', created_at: '创建时间', updated_at: '更新时间', processed_at: '处理时间',
  financial_status: '付款状态', fulfillment_status: '发货状态', status: '订单状态', return_status: '退货状态',
  current_total_price: '当前总额', email: '邮箱', tag: '标签', tag_not: '排除标签', test: '测试订单',
  id: '订单 ID', customer_id: '客户 ID', confirmation_number: '确认号', po_number: '采购单号',
  discount_code: '折扣码', delivery_method: '配送方式', gateway: '支付网关', channel: '渠道',
  channel_id: '渠道 ID', sales_channel: '销售渠道', source_name: '来源名称', source_identifier: '来源标识',
  location_id: '地点 ID', fulfillment_location_id: '发货地点 ID', reference_location_id: '参考地点 ID',
  payment_id: '支付 ID', payment_provider_id: '支付服务商 ID', credit_card_last4: '卡号后四位',
  chargeback_status: '拒付状态', fraud_protection_level: '欺诈保障级别', risk_level: '风险级别',
  requested_order_edit_status: '订单修改请求状态', subtotal_line_items_quantity: '商品数量',
  total_weight: '总重量', cart_token: '购物车令牌', checkout_token: '结账令牌',
  metafields: '订单元字段', default: '全文搜索',
};

export const filterValues: Record<string, string[]> = {
  financial_status: ['paid', 'pending', 'authorized', 'partially_paid', 'partially_refunded', 'refunded', 'voided', 'expired'],
  fulfillment_status: ['unfulfilled', 'fulfilled', 'partial', 'unshipped', 'shipped', 'scheduled', 'on_hold', 'request_declined'],
  status: ['open', 'closed', 'cancelled', 'not_closed'],
  return_status: ['return_requested', 'in_progress', 'inspection_complete', 'returned', 'return_failed', 'no_return'],
  test: ['true', 'false'], risk_level: ['high', 'medium', 'low', 'none', 'pending'],
  delivery_method: ['shipping', 'pick-up', 'retail', 'local', 'pickup-point', 'none'],
  requested_order_edit_status: ['none', 'requested', 'resolved', 'declined'],
  chargeback_status: ['accepted', 'charge_refunded', 'lost', 'needs_response', 'prevented', 'under_review', 'won'],
  fraud_protection_level: ['fully_protected', 'partially_protected', 'not_protected', 'pending', 'not_eligible', 'not_available'],
};

export interface Filter {field: string; comparison: string; value: string; metaKey: string}

export function buildSearch(filters: Filter[], advanced: string) {
  const clauses = filters.map(({field, comparison, value, metaKey}) => {
    if (!value.trim()) throw new Error('请填写每条筛选条件，或移除空条件。');
    const literal = '"' + value.trim().replace(/([\\"])/g, '\\$1') + '"';
    if (field === 'default') return literal;
    if (field === 'metafields' && !/^[\w-]+\.[\w-]+$/.test(metaKey.trim())) {
      throw new Error('元字段请填写 namespace.key。');
    }
    const key = field === 'metafields' ? 'metafields.' + metaKey.trim() : field;
    return key + ':' + comparison + literal;
  });
  if (advanced.trim()) clauses.push('(' + advanced.trim() + ')');
  return clauses.join(' AND ');
}
