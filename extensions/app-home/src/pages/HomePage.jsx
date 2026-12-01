import {useState, useRef} from 'preact/hooks';

const CUSTOMER_QUERY = `query FindCustomer($query: String!) {
  customers(first: 10, query: $query) {
    nodes { id email }
    pageInfo { hasNextPage }
  }
}`;
const SHOP_QUERY = `query ShopCurrency { shop { currencyCode } }`;
const CREATE_CUSTOMER = `mutation CreateCustomer($input: CustomerInput!) {
  customerCreate(input: $input) { customer { id } userErrors { field message } }
}`;
const CREATE_CARD = `mutation CreateCard($input: GiftCardCreateInput!) {
  giftCardCreate(input: $input) { giftCard { id } userErrors { field message } }
}`;
const SEND_CARD = `mutation SendCard($id: ID!) {
  giftCardSendNotificationToCustomer(id: $id) { giftCard { id } userErrors { field message } }
}`;

function parseRows(text, amount) {
  const seen = new Set();
  const rows = text.split(/\r?\n/).map((line, index) => ({email: line.trim(), lineNumber: index + 1})).filter(row => row.email);
  if (!amount) throw new Error('请先选择礼品卡金额。');
  if (!rows.length) throw new Error('请先输入客户邮箱。');
  return rows.map(({email, lineNumber}) => {
    if (!/^[^\s@,;"\\]+@[^\s@,;"\\]+\.[^\s@,;"\\]+$/.test(email)) {
      throw new Error(`第 ${lineNumber} 行邮箱格式错误，请每行填写一个邮箱。`);
    }
    const normalizedEmail = email.toLowerCase();
    if (seen.has(normalizedEmail)) throw new Error(`第 ${lineNumber} 行邮箱重复，请先确认名单。`);
    seen.add(normalizedEmail);
    return {email, amount, status: '待检查'};
  });
}

async function call(query, variables = {}) {
  const result = await shopify.query(query, {variables, version: '2026-10'});
  if (result.errors?.length) throw new Error(result.errors.map(item => item.message).join('；'));
  if (!result.data) throw new Error('Shopify 没有返回数据。');
  return result.data;
}

export default function HomePage() {
  const [inputs, setInputs] = useState({'50.00': '', '100.00': ''});
  const [amount, setAmount] = useState('');
  const input = inputs[amount] || '';
  const [rows, setRows] = useState([]);
  const [currency, setCurrency] = useState('');
  const [message, setMessage] = useState('');
  const [phase, setPhase] = useState('input');
  const [busy, setBusy] = useState(false);
  const locked = useRef(false);
  const current = useRef([]);
  const update = next => { current.current = next; setRows([...next]); };

  async function inspect() {
    if (locked.current) return;
    locked.current = true; setBusy(true); setMessage('');
    try {
      const parsed = parseRows(input, amount);
      const shop = await call(SHOP_QUERY);
      if (!shop.shop?.currencyCode) throw new Error('无法读取店铺币种。');
      if (shop.shop.currencyCode !== 'USD') throw new Error(`店铺默认币种为 ${shop.shop.currencyCode}，此工具仅支持美元店铺。`);
      setCurrency(shop.shop.currencyCode);
      for (const row of parsed) {
        const data = await call(CUSTOMER_QUERY, {query: `email:"${row.email}"`});
        const customers = data.customers;
        if (!customers || customers.pageInfo.hasNextPage) throw new Error(`${row.email} 匹配结果过多，请人工检查。`);
        const matched = customers.nodes.filter(item => item.email?.toLowerCase() === row.email.toLowerCase());
        if (matched.length > 1) throw new Error(`${row.email} 匹配到多个客户，请在 Shopify 客户中检查。`);
        row.customerId = matched[0]?.id;
        row.customerMissing = !row.customerId;
        row.customerStatus = row.customerId ? '已有客户' : '未找到，将创建客户';
        row.status = row.customerId ? '客户已匹配' : '待创建客户';
      }
      update(parsed); setPhase('checked');
      setMessage('名单已核对。请确认未找到的客户、金额和总额后再创建。');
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
      const row = next[i];
      if (!row.customerId) {
        row.status = '正在创建客户'; update(next);
        try {
          const data = await call(CREATE_CUSTOMER, {input: {email: row.email}});
          const result = data.customerCreate;
          if (result?.userErrors?.length) { row.status = `客户创建被拒绝：${result.userErrors.map(error => error.message).join('；')}`; failed = true; }
          else if (!result?.customer?.id) { row.status = '客户创建结果不确定，请到后台核查'; failed = true; }
          else { row.customerId = result.customer.id; row.customerStatus = '已新建客户'; }
        } catch (error) { row.status = `客户创建结果不确定，请核查：${error.message}`; failed = true; }
        update(next);
        if (failed) break;
      }
      row.status = '正在创建礼品卡'; update(next);
      try {
        const data = await call(CREATE_CARD, {input: {
          customerId: row.customerId,
          initialAmount: {amount: row.amount, currencyCode: currency},
          note: '批量礼品卡工具',
        }});
        const result = data.giftCardCreate;
        if (result?.userErrors?.length) { row.status = `创建被拒绝：${result.userErrors.map(e => e.message).join('；')}`; failed = true; }
        else if (!result?.giftCard?.id) { row.status = '创建结果不确定，请到后台核查'; failed = true; }
        else { row.cardId = result.giftCard.id; row.status = '礼品卡已创建，准备发送邮件'; }
      } catch (error) { row.status = `创建结果不确定，请核查：${error.message}`; failed = true; }
      update(next);
      if (failed) break;
      row.status = '正在请求发送'; update(next);
      try {
        const data = await call(SEND_CARD, {id: row.cardId});
        const result = data.giftCardSendNotificationToCustomer;
        if (result?.userErrors?.length) { row.status = `礼品卡已创建，发送被拒绝：${result.userErrors.map(e => e.message).join('；')}`; failed = true; }
        else if (!result?.giftCard?.id) { row.status = '礼品卡已创建，发送结果不确定，请核查'; failed = true; }
        else row.status = '礼品卡已创建，Shopify 已接受发送请求';
      } catch (error) { row.status = `礼品卡已创建，发送结果不确定，请核查：${error.message}`; failed = true; }
      update(next);
      if (failed) break;
    }
    setPhase(failed ? 'stopped' : 'done');
    setMessage(failed ? '处理已停止。部分客户、礼品卡或邮件可能已处理；请逐条核对 Shopify 后台及邮件记录，勿直接重新提交整批。' : '客户已匹配或创建，礼品卡已创建，Shopify 已接受全部邮件发送请求；这不代表邮件已送达，请检查收件箱或邮件记录。');
    locked.current = false; setBusy(false);
  }

  function reset() {
    if (busy) return;
    setInputs(previous => ({...previous, [amount]: ''})); setAmount(''); update([]); setCurrency(''); setMessage(''); setPhase('input');
  }

  return <s-page heading="批量礼品卡">
    <s-section heading="第一步：选择金额并输入名单">
      <s-paragraph>选择本批次每张礼品卡的金额，所有客户使用相同金额。</s-paragraph>
      <s-stack direction="inline" gap="small">
        <s-button variant={amount === '50.00' ? 'primary' : 'secondary'} disabled={phase !== 'input' || busy} onClick={() => setAmount('50.00')}>50 美元</s-button>
        <s-button variant={amount === '100.00' ? 'primary' : 'secondary'} disabled={phase !== 'input' || busy} onClick={() => setAmount('100.00')}>100 美元</s-button>
      </s-stack>
      <s-paragraph>{amount ? `已选择：每人 ${amount} 美元` : '请选择金额。'} 两个金额的名单分别保存，切换时不会清空；每次只处理当前选中金额的名单。</s-paragraph>
      <s-text-area label={amount ? `${Number(amount)} 美元客户邮箱` : '客户邮箱'} details="每行输入一个客户邮箱。" rows={Math.max(8, Math.min(50, input.split(/\r?\n/).length + 1))} placeholder={amount ? 'example@example.com\nother@example.com' : '请先选择金额'} value={input} disabled={!amount || phase !== 'input' || busy} onInput={event => { const value = event.currentTarget.value; setInputs(previous => ({...previous, [amount]: value})); }} />
      <s-paragraph>仅支持店铺默认币种为美元的店铺。检查名单不会创建客户、礼品卡或发送邮件；确认后将自动创建缺失客户和礼品卡，并请求发送邮件。检查后金额和名单将锁定；清空当前批次只清除当前金额的名单，另一份名单保留。</s-paragraph>
      <s-banner tone="critical">
        <s-stack direction="block" gap="small">
          <s-paragraph>大批量操作提醒</s-paragraph>
          <s-paragraph>建议每批 100 人左右；人数越多，处理时间越长，中断及核对风险越高。</s-paragraph>
          <s-paragraph>处理期间请保持页面打开，不要刷新、关闭或切换店铺，并保持网络连接。</s-paragraph>
          <s-paragraph>发生中断或错误时，请先核对 Shopify 后台和邮件记录，不要直接重新提交整批，以免重复发卡或发送邮件。</s-paragraph>
        </s-stack>
      </s-banner>
      <s-button variant="primary" disabled={busy || phase !== 'input' || !amount} onClick={inspect}>{busy && phase === 'input' ? '正在检查…' : '检查名单'}</s-button>
    </s-section>
    {message && <s-section heading="提示"><s-paragraph>{message}</s-paragraph></s-section>}
    {rows.length > 0 && <s-section heading={`第二步：核对名单 · ${rows.length} 人`}>
      <s-paragraph>每人 {rows[0].amount} {currency}，总额 {(Number(rows[0].amount) * rows.length).toFixed(2)} {currency}。</s-paragraph>
      <s-paragraph>检查时已有客户 {rows.filter(row => !row.customerMissing).length} 人；未找到客户 {rows.filter(row => row.customerMissing).length} 人。</s-paragraph>
      {phase !== 'checked' && <s-paragraph>本批已新建客户 {rows.filter(row => row.customerStatus === '已新建客户').length} 人，已确认创建礼品卡 {rows.filter(row => row.cardId).length} 张。未找到客户时才会新建，已有客户不会重复创建。</s-paragraph>}
      <s-table><s-table-header-row><s-table-header listSlot="primary">邮箱</s-table-header><s-table-header>客户</s-table-header><s-table-header>金额</s-table-header><s-table-header>状态</s-table-header></s-table-header-row>
        <s-table-body>{rows.map((row, i) => <s-table-row key={i}><s-table-cell>{row.email}</s-table-cell><s-table-cell>{row.customerStatus}</s-table-cell><s-table-cell>{row.amount} {currency}</s-table-cell><s-table-cell>{row.status}</s-table-cell></s-table-row>)}</s-table-body></s-table>
      <s-banner tone="critical">
        <s-stack direction="block">
          <s-paragraph>确认前请核对</s-paragraph>
          <s-paragraph>请核对名单、每人金额和总额。确认后将逐条创建缺失客户和礼品卡，并自动请求发送邮件；邮件可能重复发送，请先确认店铺是否已有其他自动发送流程。</s-paragraph>
          <s-paragraph>处理中不要刷新或关闭页面；中断后先核对后台和邮件记录，不要直接重试整批。</s-paragraph>
        </s-stack>
      </s-banner>
      <s-stack direction="inline" gap="small">
        {phase === 'checked' && <s-button variant="primary" disabled={busy} onClick={createCards}>自动创建缺失人员且发送礼品卡</s-button>}
        {['checked', 'stopped', 'done'].includes(phase) && <s-button disabled={busy} onClick={reset}>清空当前批次并继续</s-button>}
       </s-stack>
    </s-section>}
  </s-page>;
}
