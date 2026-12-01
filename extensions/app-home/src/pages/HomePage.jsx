import {useState, useRef} from 'preact/hooks';

const CUSTOMER_QUERY = `query FindCustomer($query: String!) {
  customers(first: 10, query: $query) {
    nodes { id email }
    pageInfo { hasNextPage }
  }
}`;
const SHOP_QUERY = `query ShopCurrency { shop { currencyCode } }`;
const SCOPES_QUERY = `query CurrentPermissions { currentAppInstallation { accessScopes { handle } } }`;
const CREATE_CARD = `mutation CreateCard($input: GiftCardCreateInput!) {
  giftCardCreate(input: $input) { giftCard { id } userErrors { field message } }
}`;
const SEND_CARD = `mutation SendCard($id: ID!) {
  giftCardSendNotificationToCustomer(id: $id) { giftCard { id } userErrors { field message } }
}`;

function parseRows(text) {
  const seen = new Set();
  const rows = text.split(/\r?\n/).map(line => line.trim()).filter(Boolean);
  if (!rows.length) throw new Error('请先输入邮箱和金额。');
  if (rows.length > 50) throw new Error('每批最多 50 条，请分批处理。');
  return rows.map((line, index) => {
    const parts = line.split(/[,，\t]/).map(part => part.trim());
    const [email = '', amount = ''] = parts;
    if (parts.length !== 2 || !/^[^\s@,;"\\]+@[^\s@,;"\\]+\.[^\s@,;"\\]+$/.test(email)) {
      throw new Error(`第 ${index + 1} 行格式错误，请填写 邮箱,金额。`);
    }
    if (!/^(?:0|[1-9]\d{0,6})(?:\.\d{1,2})?$/.test(amount) || Number(amount) <= 0) {
      throw new Error(`第 ${index + 1} 行金额无效，须大于 0 且最多两位小数。`);
    }
    const normalizedEmail = email.toLowerCase();
    if (seen.has(normalizedEmail)) throw new Error(`第 ${index + 1} 行邮箱重复，请先确认名单。`);
    seen.add(normalizedEmail);
    return {email, amount: Number(amount).toFixed(2), status: '待检查'};
  });
}

async function call(query, variables = {}) {
  const result = await shopify.query(query, {variables, version: '2026-10'});
  if (result.errors?.length) throw new Error(result.errors.map(item => item.message).join('；'));
  if (!result.data) throw new Error('Shopify 没有返回数据。');
  return result.data;
}

export default function HomePage() {
  const [input, setInput] = useState('');
  const [rows, setRows] = useState([]);
  const [currency, setCurrency] = useState('');
  const [message, setMessage] = useState('');
  const [phase, setPhase] = useState('input');
  const [busy, setBusy] = useState(false);
  const locked = useRef(false);
  const current = useRef([]);
  const update = next => { current.current = next; setRows([...next]); };

  async function inspectPermissions() {
    if (locked.current) return;
    locked.current = true; setBusy(true); setMessage('');
    try {
      const data = await call(SCOPES_QUERY);
      const scopes = data.currentAppInstallation?.accessScopes;
      if (!scopes) throw new Error('无法读取当前应用授权。');
      setMessage(`当前应用已获授权：${scopes.map(scope => scope.handle).join('、') || '无'}。此结果不代表受保护客户数据权限或当前员工权限一定已开通。`);
    } catch (error) { setMessage(`读取应用权限失败：${error.message}`); }
    finally { locked.current = false; setBusy(false); }
  }

  async function inspect() {
    if (locked.current) return;
    locked.current = true; setBusy(true); setMessage('');
    try {
      const parsed = parseRows(input);
      const shop = await call(SHOP_QUERY);
      if (!shop.shop?.currencyCode) throw new Error('无法读取店铺币种。');
      setCurrency(shop.shop.currencyCode);
      for (const row of parsed) {
        const data = await call(CUSTOMER_QUERY, {query: `email:"${row.email}"`});
        const customers = data.customers;
        if (!customers || customers.pageInfo.hasNextPage) throw new Error(`${row.email} 匹配结果过多，请人工检查。`);
        const matched = customers.nodes.filter(item => item.email?.toLowerCase() === row.email.toLowerCase());
        if (matched.length !== 1) throw new Error(`${row.email} 未找到唯一的已有客户，请在 Shopify 客户中检查。`);
        row.customerId = matched[0].id;
        row.status = '客户已匹配';
      }
      update(parsed); setPhase('checked');
      setMessage('名单已核对。请确认金额及店铺币种后再创建。');
    } catch (error) { setMessage(`检查未完成：${error.message}`); }
    finally { locked.current = false; setBusy(false); }
  }

  async function createCards() {
    if (locked.current || phase !== 'checked') return;
    locked.current = true; setBusy(true); setMessage('');
    const next = current.current.map(row => ({...row}));
    setPhase('creating');
    let failed = false;
    for (let i = 0; i < next.length; i++) {
      const row = next[i]; row.status = '正在创建'; update(next);
      try {
        const data = await call(CREATE_CARD, {input: {
          customerId: row.customerId,
          initialAmount: {amount: row.amount, currencyCode: currency},
          note: '批量礼品卡工具',
        }});
        const result = data.giftCardCreate;
        if (result?.userErrors?.length) { row.status = `创建被拒绝：${result.userErrors.map(e => e.message).join('；')}`; failed = true; }
        else if (!result?.giftCard?.id) { row.status = '创建结果不确定，请到后台核查'; failed = true; }
        else { row.cardId = result.giftCard.id; row.status = '已创建，待核实通知'; }
      } catch (error) { row.status = `创建结果不确定，请核查：${error.message}`; failed = true; }
      update(next);
      if (failed) break;
    }
    setPhase(failed ? 'stopped' : 'created');
    setMessage(failed ? '已停止。请核对 Shopify 后台，勿直接重新提交整批。' : '创建完成。请先确认 Shopify 是否已经自动发出礼品卡邮件，再决定是否发送通知。');
    locked.current = false; setBusy(false);
  }

  async function sendCards() {
    if (locked.current || phase !== 'created') return;
    locked.current = true; setBusy(true); setPhase('sending'); setMessage('');
    const next = current.current.map(row => ({...row}));
    let failed = false;
    for (const row of next) {
      row.status = '正在请求发送'; update(next);
      try {
        const data = await call(SEND_CARD, {id: row.cardId});
        const result = data.giftCardSendNotificationToCustomer;
        if (result?.userErrors?.length) { row.status = `发送被拒绝：${result.userErrors.map(e => e.message).join('；')}`; failed = true; }
        else if (!result?.giftCard?.id) { row.status = '发送结果不确定，请核查'; failed = true; }
        else row.status = 'Shopify 已接受发送请求';
      } catch (error) { row.status = `发送结果不确定，请核查：${error.message}`; failed = true; }
      update(next);
      if (failed) break;
    }
    setPhase(failed ? 'stopped' : 'done');
    setMessage(failed ? '已停止，先核查礼品卡和邮件记录，勿直接重试。' : 'Shopify 已接受发送请求；请检查测试邮箱，接口成功不等于邮件已送达。');
    locked.current = false; setBusy(false);
  }

  function reset() {
    if (busy) return;
    setInput(''); update([]); setCurrency(''); setMessage(''); setPhase('input');
  }

  return <s-page heading="批量礼品卡">
    <s-section heading="第一步：输入名单">
      <s-paragraph>每行填写一个已存在的客户邮箱和金额，用逗号分隔；最多 50 行。</s-paragraph>
      <s-text-area label="邮箱和金额" placeholder={'example@example.com,10.00\nother@example.com,20.00'} value={input} disabled={phase !== 'input' || busy} onInput={event => setInput(event.currentTarget.value)} />
      <s-paragraph>金额使用店铺默认币种。测试请使用自己的邮箱和小额金额。</s-paragraph>
      <s-button variant="primary" disabled={busy || phase !== 'input'} onClick={inspect}>检查名单</s-button>
      <s-button disabled={busy} onClick={inspectPermissions}>查看应用权限</s-button>
    </s-section>
    {message && <s-section heading="提示"><s-paragraph>{message}</s-paragraph></s-section>}
    {rows.length > 0 && <s-section heading={`名单预览 · ${rows.length} 人 · ${currency}`}>
      <s-table><s-table-header-row><s-table-header listSlot="primary">邮箱</s-table-header><s-table-header>金额</s-table-header><s-table-header>状态</s-table-header></s-table-header-row>
        <s-table-body>{rows.map((row, i) => <s-table-row key={i}><s-table-cell>{row.email}</s-table-cell><s-table-cell>{row.amount} {currency}</s-table-cell><s-table-cell>{row.status}</s-table-cell></s-table-row>)}</s-table-body></s-table>
      <s-paragraph>处理过程中保持页面打开。刷新或关闭后当前进度不会保存，重新操作前请检查 Shopify 后台。</s-paragraph>
      {phase === 'checked' && <s-button variant="primary" disabled={busy} onClick={createCards}>确认创建礼品卡</s-button>}
      {phase === 'created' && <s-button variant="primary" disabled={busy} onClick={sendCards}>已确认未自动发送，发送通知</s-button>}
      {['checked', 'created', 'stopped', 'done'].includes(phase) && <s-button disabled={busy} onClick={reset}>清空并开始新批次</s-button>}
    </s-section>}
  </s-page>;
}
