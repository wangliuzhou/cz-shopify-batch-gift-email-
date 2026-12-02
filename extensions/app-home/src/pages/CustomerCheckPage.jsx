import {useRef, useState} from 'preact/hooks';
import {findCustomerByEmail} from './customerLookup.js';

const EMAIL_PATTERN = /^[^\s@,;"\\]+@[^\s@,;"\\]+\.[^\s@,;"\\]+$/;

export default function CustomerCheckPage({onBack}) {
  const [input, setInput] = useState('');
  const [rows, setRows] = useState([]);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [copyMessage, setCopyMessage] = useState('');
  const locked = useRef(false);

  const missingEmails = rows.filter(row => row.status === '未找到').map(row => row.email);

  async function checkCustomers() {
    if (locked.current) return;
    const emails = input.split(/\r?\n/).map(email => email.trim()).filter(Boolean);
    if (!emails.length) {
      setMessage('请先输入邮箱，每行一个。');
      return;
    }

    locked.current = true;
    setBusy(true);
    setMessage('');
    setCopyMessage('');
    const next = emails.map(email => ({email, status: '等待检查'}));
    const update = () => setRows(next.map(row => ({...row})));
    update();

    try {
      for (const row of next) {
        if (!EMAIL_PATTERN.test(row.email)) {
          row.status = '邮箱格式错误';
          update();
          continue;
        }
        row.status = '正在检查';
        update();
        try {
          const customer = await findCustomerByEmail(row.email);
          row.status = customer ? '已找到' : '未找到';
        } catch (error) {
          row.status = `查询失败：${error.message}`;
        }
        update();
      }
      setMessage('检查完成。请处理查询失败或格式错误的邮箱。');
    } finally {
      locked.current = false;
      setBusy(false);
    }
  }

  async function copyMissingEmails() {
    try {
      await navigator.clipboard.writeText(missingEmails.join('\n'));
      setCopyMessage('已复制未找到的邮箱。');
    } catch (error) {
      setCopyMessage('无法自动复制，请在下方文本框中手动选择并复制。');
    }
  }

  return <s-page heading="检查客户名单">
    <s-section>
      <s-button disabled={busy} onClick={onBack}>返回批量礼品卡</s-button>
      <s-paragraph>每行输入一个邮箱，检查是否存在于 Shopify 客户中。</s-paragraph>
      <s-text-area label="客户邮箱" rows={10} value={input} disabled={busy}
        placeholder={'example@example.com\nother@example.com'}
        onInput={event => {
          setInput(event.currentTarget.value);
          setRows([]);
          setMessage('');
          setCopyMessage('');
        }} />
      <s-button variant="primary" disabled={busy} onClick={checkCustomers}>
        {busy ? '正在检查…' : '开始检查'}
      </s-button>
      {message && <s-paragraph>{message}</s-paragraph>}
    </s-section>

    {rows.length > 0 && <s-section heading="检查结果">
      <s-paragraph>
        共 {rows.length} 条，已找到 {rows.filter(row => row.status === '已找到').length} 条，
        未找到 {missingEmails.length} 条，待检查 {rows.filter(row => row.status === '等待检查' || row.status === '正在检查').length} 条，
        异常 {rows.filter(row => row.status === '邮箱格式错误' || row.status.startsWith('查询失败')).length} 条。
      </s-paragraph>
      <s-table>
        <s-table-header-row><s-table-header listSlot="primary">邮箱</s-table-header><s-table-header>状态</s-table-header></s-table-header-row>
        <s-table-body>{rows.map((row, index) => <s-table-row key={index}>
          <s-table-cell>{row.email}</s-table-cell><s-table-cell>{row.status}</s-table-cell>
        </s-table-row>)}</s-table-body>
      </s-table>
      {missingEmails.length > 0 && <s-stack direction="block" gap="small">
        <s-text-area label="未找到的邮箱" details="每行一个邮箱，可以复制给运营。"
          rows={Math.max(4, Math.min(15, missingEmails.length))} readOnly value={missingEmails.join('\n')} />
        <s-button onClick={copyMissingEmails}>复制未找到的邮箱</s-button>
        {copyMessage && <s-paragraph>{copyMessage}</s-paragraph>}
      </s-stack>}
    </s-section>}
  </s-page>;
}
