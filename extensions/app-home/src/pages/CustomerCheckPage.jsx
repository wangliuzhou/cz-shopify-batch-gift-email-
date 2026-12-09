import {useRef, useState} from 'preact/hooks';
import {errorMessage} from '../errorMessage.js';
import {findCustomerByEmail} from './customerLookup.js';

const EMAIL_PATTERN = /^[^\s@,;"\\]+@[^\s@,;"\\]+\.[^\s@,;"\\]+$/;

export default function CustomerCheckPage({active}) {
  const [input, setInput] = useState('');
  const [rows, setRows] = useState([]);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const locked = useRef(false);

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
          row.status = `查询失败：${errorMessage(error)}`;
        }
        update();
      }
      setMessage('检查完成。请处理查询失败或格式错误的邮箱。');
    } finally {
      locked.current = false;
      setBusy(false);
    }
  }

  if (!active) return null;
  const missingEmails = rows.filter(row => row.status === '未找到').map(row => row.email);
  return <s-page heading="检查客户名单">
    <s-section heading="待检查名单">
      <s-text-area label="客户邮箱" details="每行一个邮箱，用于查找店铺中已有的客户。" rows={8} value={input} disabled={busy}
        placeholder={'example@example.com\nother@example.com'}
        onInput={event => {
          setInput(event.currentTarget.value);
          setRows([]);
          setMessage('');
        }} />
      <s-button variant="primary" disabled={busy || !input.trim()} onClick={checkCustomers}>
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
      </s-stack>}
    </s-section>}
  </s-page>;
}
