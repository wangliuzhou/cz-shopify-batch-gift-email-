const CUSTOMER_QUERY = `query FindCustomer($query: String!) {
  customers(first: 10, query: $query) {
    nodes { id email }
    pageInfo { hasNextPage }
  }
}`;

export async function findCustomerByEmail(email) {
  const result = await shopify.query(CUSTOMER_QUERY, {
    variables: {query: `email:"${email}"`},
    version: '2026-10',
  });
  if (result.errors?.length) throw new Error(result.errors.map(item => item.message).join('；'));
  const customers = result.data?.customers;
  if (!customers || !customers.pageInfo || customers.pageInfo.hasNextPage || !customers.nodes) {
    throw new Error('客户查询结果不完整，请人工检查');
  }
  if (customers.nodes.some(item => !item.email || !item.id)) {
    throw new Error('客户邮箱不可用，请检查客户数据访问权限');
  }
  const matched = customers.nodes.filter(item => item.email.toLowerCase() === email.toLowerCase());
  if (matched.length > 1) throw new Error('匹配到多个客户，请在 Shopify 客户中检查');
  return matched[0] || null;
}
