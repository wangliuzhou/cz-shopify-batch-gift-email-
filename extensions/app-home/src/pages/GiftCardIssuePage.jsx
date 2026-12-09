import {useMemo, useRef, useState} from 'preact/hooks';
import {signal} from '@preact/signals';
import {errorMessage} from '../errorMessage.js';
import GiftCardProgressTable from './GiftCardProgressTable.jsx';
import {findCustomerByEmail} from './customerLookup.js';
import {expiryInOneYear} from './giftCardExpiry.js';

const READ_DELAY_MS = 250;
const WRITE_DELAY_MS = 500;
const SHOP_QUERY = `query ShopCurrency { shop { currencyCode ianaTimezone } }`;
const CREATE_CUSTOMER = `mutation CreateCustomer($input: CustomerInput!) {
  customerCreate(input: $input) { customer { id } userErrors { field message } }
}`;
const CREATE_CARD = `mutation CreateCard($input: GiftCardCreateInput!) {
  giftCardCreate(input: $input) { giftCard { id expiresOn } userErrors { field message } }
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
    return {email, amount, customerStatus: signal('待检查'), status: signal('等待检查')};
  });
}

async function call(query, variables = {}) {
  const result = await shopify.query(query, {variables, version: '2026-10'});
  if (result.errors?.length) throw new Error(result.errors.map(item => item.message).join('；'));
  if (!result.data) throw new Error('Shopify 没有返回数据。');
  return result.data;
}

async function nextRequest(delayMs, send) {
  await new Promise(resolve => setTimeout(resolve, delayMs));
  return send();
}

export default function GiftCardIssuePage({active}) {
  const [inputs, setInputs] = useState({'50.00': '', '100.00': ''});
  const [amount, setAmount] = useState('');
  const input = inputs[amount] || '';
  const inputHeight = useMemo(() => Math.max(8, Math.min(50, input.split(/\r?\n/).length + 1)), [input]);
  const [batch, setBatch] = useState(null);
  const [message, setMessage] = useState('');
  const [phase, setPhase] = useState('input');
  const [busy, setBusy] = useState(false);
  const locked = useRef(false);
  async function processBatch() {
    if (locked.current) return;
    locked.current = true; setBusy(true); setMessage('');
    let started = false;
    let currentEmail;
    try {
      const rows = parseRows(input, amount);
      const run = {rows, currency: '', existing: 0, missing: 0, createdCustomers: 0, createdCards: 0};
      started = true;
      function report(row, status) {
        row.status.value = status;
        setBatch({...run});
      }
      setBatch({...run});
      setPhase('processing');
      const {shop} = await nextRequest(READ_DELAY_MS, () => call(SHOP_QUERY));
      if (!shop?.currencyCode || !shop.ianaTimezone) throw new Error('无法读取店铺币种或时区。');
      if (shop.currencyCode !== 'USD') throw new Error(`店铺默认币种为 ${shop.currencyCode}，此工具仅支持美元店铺。`);
      run.currency = shop.currencyCode;
      for (const row of rows) {
        currentEmail = row.email;
        report(row, '正在检查客户');
        try {
          const customer = await nextRequest(READ_DELAY_MS, () => findCustomerByEmail(row.email));
          row.customerId = customer?.id;
          if (row.customerId) run.existing++;
          else run.missing++;
          row.customerStatus.value = row.customerId ? '已有客户' : '未找到客户';
          report(row, row.customerId ? '客户已匹配' : '等待创建客户');
        } catch (error) {
          report(row, `客户检查失败：${errorMessage(error)}`);
          throw error;
        }
      }

      for (const row of rows) {
        currentEmail = row.email;
        if (!row.customerId) {
          report(row, '正在创建客户');
          try {
            const data = await nextRequest(WRITE_DELAY_MS, () => call(CREATE_CUSTOMER, {input: {email: row.email}}));
            const result = data.customerCreate;
            if (result?.userErrors?.length) throw new Error(`客户创建被拒绝：${result.userErrors.map(error => error.message).join('；')}`);
            if (!result?.customer?.id) throw new Error('客户创建结果不确定，请到后台核查');
            row.customerId = result.customer.id;
            run.createdCustomers++;
            report(row, '客户已创建');
          } catch (error) {
            report(row, `客户创建未完成，请核查：${errorMessage(error)}`);
            throw error;
          }
        }
        report(row, '正在创建礼品卡');
        try {
          const data = await nextRequest(WRITE_DELAY_MS, () => {
            row.expiresOn = expiryInOneYear(shop.ianaTimezone);
            return call(CREATE_CARD, {input: {
              customerId: row.customerId,
              initialAmount: {amount: row.amount, currencyCode: shop.currencyCode},
              expiresOn: row.expiresOn,
              note: '批量礼品卡工具',
            }});
          });
          const result = data.giftCardCreate;
          if (result?.userErrors?.length) throw new Error(`创建被拒绝：${result.userErrors.map(e => e.message).join('；')}`);
          if (!result?.giftCard?.id) throw new Error('创建结果不确定，请到后台核查');
          row.cardId = result.giftCard.id;
          run.createdCards++;
          if (result.giftCard.expiresOn !== row.expiresOn) throw new Error('返回的到期日与预期不符');
          report(row, '礼品卡已创建，邮件待核查');
        } catch (error) {
          const status = row.cardId ? '礼品卡已创建，请核查有效期' : '礼品卡创建未完成，请核查';
          report(row, `${status}：${errorMessage(error)}`);
          throw error;
        }
      }
      setPhase('done');
      setMessage('名单处理完成，请检查 Shopify 后台及收件箱确认邮件发送情况。');
    } catch (error) {
      setPhase(started ? 'stopped' : 'input');
      setMessage(`处理已停止${currentEmail ? `（${currentEmail}）` : ''}：${errorMessage(error)}。如已开始创建，请先核查后台记录，勿直接重新提交整批。`);
    } finally {
      locked.current = false; setBusy(false);
    }
  }

  function reset() {
    if (busy) return;
    setInputs(previous => ({...previous, [amount]: ''})); setAmount(''); setBatch(null); setMessage(''); setPhase('input');
  }

  if (!active) return null;
  const rows = batch?.rows || [];
  return <s-page heading="批量发放礼品卡">
    <s-section heading="发放名单">
      <s-choice-list label="每人金额" name="gift-card-amount" values={amount ? [amount] : []}
        disabled={phase !== 'input' || busy} details="两个面额各自保留一份名单，本次仅处理选中面额。"
        onChange={event => setAmount(event.currentTarget.values[0] || '')}>
        <s-choice value="50.00">50 美元</s-choice>
        <s-choice value="100.00">100 美元</s-choice>
      </s-choice-list>
      <s-text-area label={amount ? `${Number(amount)} 美元客户邮箱` : '客户邮箱'} details="每行输入一个客户邮箱。" rows={inputHeight} placeholder={amount ? 'example@example.com\nother@example.com' : '请先选择金额'} value={input} disabled={!amount || phase !== 'input' || busy} onInput={event => { const value = event.currentTarget.value; setInputs(previous => ({...previous, [amount]: value})); }} />
      <s-paragraph>仅支持美元店铺。开始后会逐个检查邮箱、创建缺失的客户，并为每人发放一张礼品卡。有效期为发卡日起一年，按店铺时区计算。</s-paragraph>
      <s-banner tone="warning" heading="发放期间请保持页面打开">
        请保持电脑唤醒和网络连接。刷新或关闭页面会中断发放。中断后请先核对后台记录和邮件，以免重复发卡。
      </s-banner>
      <s-button variant="primary" disabled={busy || phase !== 'input' || !amount || !input.trim()} onClick={processBatch}>{busy ? '正在发放…' : '开始发放礼品卡'}</s-button>
    </s-section>
    {message && <s-section key="message" heading="提示"><s-paragraph>{message}</s-paragraph></s-section>}
    {rows.length > 0 && <s-section key="progress" heading={`处理进度 · ${rows.length} 人`}>
      <s-paragraph>每人 {rows[0].amount} {batch.currency}，总额 {(Number(rows[0].amount) * rows.length).toFixed(2)} {batch.currency}。</s-paragraph>
      <s-paragraph>检查时已有客户 {batch.existing} 人，未找到客户 {batch.missing} 人，待检查 {rows.length - batch.existing - batch.missing} 人。</s-paragraph>
      <s-paragraph>本批已新建客户 {batch.createdCustomers} 人，已确认创建礼品卡 {batch.createdCards} 张。</s-paragraph>
      <GiftCardProgressTable rows={rows} />
      <s-stack direction="inline" gap="small">
        {['stopped', 'done'].includes(phase) && <s-button disabled={busy} onClick={reset}>清空当前批次并继续</s-button>}
       </s-stack>
    </s-section>}
  </s-page>;
}
